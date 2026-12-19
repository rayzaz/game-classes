export const IMAGE_ENDPOINT='/.netlify/functions/artifact-images-v109';
export const IMAGE_EVENT='sira-artifact-images-v109';
export type ImageIndex={staticIds:Set<string>;uploaded:Record<string,string>;online:boolean};
let cached:Promise<ImageIndex>|undefined;
let cachedAt=0;
const validId=(x:unknown):x is string=>typeof x==='string'&&/^ART-\d{4}$/.test(x);
export function loadImageIndex(refresh=false):Promise<ImageIndex>{
 if(refresh||Date.now()-cachedAt>60000)cached=undefined;
 if(!cached){cachedAt=Date.now();cached=Promise.all([
  fetch('/artifacts/manifest.json',{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error();const d=await r.json();return new Set<string>(Array.isArray(d.ids)?d.ids.filter(validId):[]);}).catch(()=>new Set<string>()),
  fetch(IMAGE_ENDPOINT,{cache:'no-store',credentials:'same-origin'}).then(async r=>{const d=await r.json();if(!r.ok||d.ok!==true||!d.items||typeof d.items!=='object'||Array.isArray(d.items))throw Error();const entries=Object.entries(d.items);if(entries.some(([id,sha])=>!validId(id)||typeof sha!=='string'||!(/^[a-f0-9]{64}$/).test(sha)))throw Error();return {uploaded:Object.fromEntries(entries) as Record<string,string>,online:true};}).catch(()=>({uploaded:{} as Record<string,string>,online:false}))
 ]).then(([staticIds,{uploaded,online}])=>{if(!online)cachedAt=0;return {staticIds,uploaded,online};});}
 return cached;
}
export function imageUrl(index:ImageIndex,id:string){const sha=index.uploaded[id];return sha?IMAGE_ENDPOINT+'?id='+encodeURIComponent(id)+'&v='+sha:index.staticIds.has(id)?'/artifacts/'+id+'.webp':'';}
export function invalidateImages(){cached=undefined;window.dispatchEvent(new Event(IMAGE_EVENT));}
