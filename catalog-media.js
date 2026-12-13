// Shared by the authenticated editor and the one-time Node migration.
// Keep the input untouched until every upload has been downloaded and verified.
async function prepareCatalogMedia(input,{upload,read,thumbnail,decode,validUrl,skip=new Set(),backfill=false}){
  const catalog=structuredClone(input);
  const sources=new Map(),thumbs=new Map(),verified=new Map();
  const urls=new Set();
  function inline(src){return typeof src==='string' && /^data:image\//i.test(src)}
  async function digest(blob){
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),
      n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function store(blob,small){
    if(!blob.size || !['image/webp','image/png'].includes(blob.type))throw Error('Invalid catalog image');
    const hash=await digest(blob);
    if(verified.has(hash)){
      const existing=verified.get(hash);
      if(small && Math.max(existing.width,existing.height)>320)throw Error('Invalid thumbnail dimensions');
      return existing.url;
    }
    const url=await upload(blob);
    if(!validUrl(url) || urls.has(url))throw Error('Invalid or reused public media URL');
    urls.add(url);
    const copy=await read(url);
    if(copy.size!==blob.size || copy.type!==blob.type || await digest(copy)!==hash)
      throw Error('Media verification failed');
    const {width,height}=await decode(copy);
    if(!width || !height || (small && Math.max(width,height)>320))throw Error('Invalid image dimensions');
    verified.set(hash,{url,width,height});
    return url;
  }
  async function move(src){
    if(!inline(src) || skip.has(src))return src;
    if(!/^data:image\/(webp|png);base64,[a-z0-9+/]+={0,2}$/i.test(src))
      throw Error('Unexpected inline image format');
    if(!sources.has(src)){
      const blob=await (await fetch(src)).blob();
      sources.set(src,{blob,url:await store(blob,false)});
    }
    return sources.get(src).url;
  }
  for(const row of catalog.categories)if(row[2])row[2]=await move(row[2]);
  for(const item of [...catalog.products,...catalog.banners]){
    if(item.image)item.image=await move(item.image);
    if(item.detail)item.detail=await move(item.detail);
    if(item.gallery)for(const [i,src] of item.gallery.entries())item.gallery[i]=await move(src);
  }
  for(const [i,item] of catalog.products.entries()){
    const src=input.products[i].image;
    const original=sources.get(src);
    if(!original && !(backfill && validUrl(src) && !validUrl(item.thumbnail)))continue;
    if(!thumbs.has(src)){
      const blob=original?.blob || await read(src);
      const small=await thumbnail(blob);
      if(small.type!=='image/webp')throw Error('WebP thumbnail required');
      thumbs.set(src,await store(small,true));
    }
    item.thumbnail=thumbs.get(src);
  }
  return {catalog,originals:sources.size,thumbnails:thumbs.size,verified:verified.size};
}
if(typeof module!=='undefined')module.exports={prepareCatalogMedia};
