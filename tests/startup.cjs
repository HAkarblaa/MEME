// Browser benchmark with real MEME assets and a deterministic simulated Adam API.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'meme-start-'));
const photos=fs.readdirSync('.').filter(f=>f.endsWith('.webp') && !f.startsWith('category-depth'));
const catalog={products:[],categories:[['face','Face','face']],banners:[],settings:{name:'MEME'},reservations:[]};

let inline=0;
for(let i=0;inline<1795000;i++){
  const file=photos[i%photos.length],bytes=fs.readFileSync(file);
  const image='data:image/webp;base64,'+bytes.toString('base64');
  inline+=image.length;
  catalog.products.push({id:'p'+i,category:'face',name:'Product '+i,price:1000,stock:5,image});
}
let payload=JSON.stringify(catalog),chrome,timeout,run=0;
const results=[],media=new Map();
const urls=process.argv.includes('--urls');
let mediaReads=0;
async function prepare(){
  const source=await (await fetch('/source')).json();
  const result=await prepareCatalogMedia(source,{
    upload:async blob=>(await fetch('/media',{method:'POST',body:blob})).text(),
    read:async url=>(await fetch(url,{cache:'no-store'})).blob(),
    decode:async blob=>{const img=await createImageBitmap(blob);const {width,height}=img;img.close();return {width,height}},
    validUrl:url=>url.startsWith(location.origin+'/storage/'),
    thumbnail:makeThumbnail
  });
  await fetch('/prepared',{method:'POST',body:JSON.stringify(result)});
  location.replace('/index.html?launch=1');
}
function observe(){
  localStorage.setItem('adam-independent-auth-customer','fixture');
  localStorage.setItem('meme-push-choice-customer','off');
  let first,ready;
  function poll(){
    if(!first && document.querySelector('.product-card'))first=performance.now();
    if(!ready && document.querySelector('.product-card [data-add]:enabled'))ready=performance.now();
    if(!ready)return requestAnimationFrame(poll);
    const card=document.querySelector('.product-card img');
    if(!card.complete || !card.naturalWidth)return requestAnimationFrame(poll);
    fetch('/result',{method:'POST',body:JSON.stringify({
      first:Math.round(first),ready:Math.round(ready),image:Math.round(performance.now())
    })})
      .then(r=>r.text()).then(next=>{if(next==='again')location.reload()});
  }
  requestAnimationFrame(poll);
}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname.slice(1);
  const end=(type,body)=>{res.setHeader('Content-Type',type);res.end(body)};
  if(name==='prepare')return end('text/html','<script src="catalog-media.js"></script><script src="media.js"></script><script>('+prepare.toString()+')()</script>');
  if(name==='source')return end('application/json',payload);
  if(name==='media'||name==='prepared'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    if(name==='media'){
      const key='storage/v1/object/public/lamsa-catalog/'+crypto.randomUUID()+'.webp';
      media.set(key,bytes);
      return res.end('http://127.0.0.1:'+server.address().port+'/'+key);
    }
    const {catalog:out,originals,thumbnails,verified}=JSON.parse(bytes);
    payload=JSON.stringify(out);
    assert(!payload.includes('base64'));
    assert.equal(out.products.length,catalog.products.length);
    console.log({originals,thumbnails,verified,mediaBytes:[...media.values()].reduce((n,b)=>n+b.length,0)});
    mediaReads=0;
    return res.end();
  }
  if(name==='result'){
    let body='';for await(const chunk of req)body+=chunk;
    results.push({...JSON.parse(body),mediaReads});console.log('run',++run,results.at(-1));
    if(run===6){
      const median=field=>results.slice(1).map(r=>r[field]).sort((a,b)=>a-b)[2];
      console.log({products:catalog.products.length,inlineBytes:urls?0:inline,storefrontBytes:Buffer.byteLength(payload),
        repeatMedianFirstMs:median('first'),repeatMedianReadyMs:median('ready'),repeatMedianImageMs:median('image')});
      res.end();finish(0);return;
    }
    res.end('again');return;
  }
  if(name.startsWith('api/')){
    const data={
      'auth/session':{session:{user:{id:'buyer',email:'buyer@example.invalid'}}},
      'rpc/is_store_admin':false,'data/lamsa_accounts':{status:'approved',full_name:'Sample'},
      'data/lamsa_favorites':[],'data/lamsa_saved_searches':[],'data/orders':[],'meme/push':{count:0}
    };
    const body=name==='api/rpc/lamsa_storefront'?payload:JSON.stringify(data[name.slice(4)]??null);
    req.resume();
    // 100 ms request latency plus one millisecond per 1000 bytes (8 Mbit/s).
    setTimeout(()=>end('application/json',body),100+Math.ceil(Buffer.byteLength(body)/1000));
    return;
  }
  if(media.has(name)){
    mediaReads++;
    const bytes=media.get(name);
    if(payload.includes('base64'))return end('image/webp',bytes);
    return setTimeout(()=>end('image/webp',bytes),100+Math.ceil(bytes.length/1000));
  }
  if(!/^[\w.-]+\.(html|js|css|webp|png|webmanifest)$/.test(name)||!fs.existsSync(name)){res.writeHead(404).end();return}
  let body=fs.readFileSync(name);
  if(name==='index.html')body=body.toString().replace(/<link [^>]*https:[^>]*>/g,'')
    .replace('</head>','<script>('+observe.toString()+')()</script></head>');
  const mime={js:'application/javascript',css:'text/css',html:'text/html',webp:'image/webp',png:'image/png',webmanifest:'application/manifest+json'};
  end(mime[name.split('.').pop()]+'; charset=utf-8',body);
});
function finish(code){
  clearTimeout(timeout);process.exitCode=code;server.close();server.closeAllConnections();chrome.kill();
}
server.listen(0,'127.0.0.1',()=>{
  const origin='http://127.0.0.1:'+server.address().port;
  chrome=spawn(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new','--window-size=390,844','--disable-background-networking','--no-first-run','--disable-sync','--disable-extensions',
      '--user-data-dir='+profile,origin+(urls?'/prepare':'/index.html?launch=1')],{windowsHide:true,stdio:'ignore'});
  chrome.on('exit',()=>{if(server.listening)finish(1);fs.rm(profile,{recursive:true,force:true,maxRetries:5},()=>{})});
  timeout=setTimeout(()=>{console.error('Startup timeout');finish(1)},55000);
});
