// Run from the repository root. Serve only the local fixture and the store's static assets.
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'meme-browser-'));
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.slice(1);
 if(name==='result'){
   let data='';
   req.on('data',c=>data+=c);
   req.on('end',()=>{console.log(data);res.end();if(data.startsWith('FAIL')||data==='DONE')finish(data!=='DONE')});
   return;
 }
 // Sign in as the admin first; the fixture switches to the customer half itself.
 if(name==='start'){res.setHeader('Content-Type','text/html');res.end("<script>localStorage.setItem('adam-independent-auth-session','fixture');localStorage.setItem('meme-site-role','manager');location.replace('/index.html#manage')</script>");return}
 if(!/^[\w.-]+\.(html|js|css|webp|png)$/.test(name)||(name!=='fixture.js'&&!fs.existsSync(name))){res.writeHead(404);res.end();return}
 let bytes=fs.readFileSync(name==='fixture.js'?'tests/fixture.js':name);
 if(name.endsWith('.html'))bytes=bytes.toString().replace(/<link [^>]*https:[^>]*>/g,'').replace('</head>','<script defer src="fixture.js"></script></head>');

 if(name==='app.js')bytes=bytes.toString().replace(/loadCloud\(\);\s*$/,'');
 res.setHeader('Content-Type',({html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',png:'image/png'})[name.split('.').pop()]+'; charset=utf-8');
 res.end(bytes);
});
let chrome,timeout;
function finish(failed){
 clearTimeout(timeout);process.exitCode=Number(failed);server.close();server.closeAllConnections();chrome.stderr.destroy();chrome.stdout.destroy();chrome.stdin.destroy();chrome.kill();
}
server.listen(0,'127.0.0.1',()=>{
 chrome=cp.spawn(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--window-size=390,844','--autoplay-policy=no-user-gesture-required','--disable-gpu','--disable-gpu-compositing','--disable-background-networking','--no-first-run','--disable-sync','--disable-extensions','--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/start'],{windowsHide:true});
 chrome.stderr.on('data',c=>{if(/Access is denied|FATAL|CONSOLE/.test(String(c)))console.error(String(c).slice(0,400))});
 chrome.on('exit',()=>{if(server.listening)finish(true);fs.rm(profile,{recursive:true,force:true,maxRetries:5},()=>{})});
 timeout=setTimeout(()=>{console.error('Browser timeout');finish(true)},30000);
});
