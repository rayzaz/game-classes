import {createHash} from 'node:crypto';
export const IMAGE_LIMIT=750000;
const SHA=/^[a-f0-9]{64}$/,ID=/^ART-\d{4}$/;
const KEY='manifest-v1',readOptions={type:'json',consistency:'strong'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const hash=b=>createHash('sha256').update(b).digest('hex');
// Standard RIFF WebP stills, including the extended VP8X+ICCP container
// emitted by some browser encoders. Never accept animation or multiple frames.
export function validWebp(b){
 if(!Buffer.isBuffer(b)||b.length<26||b.length>IMAGE_LIMIT||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)!==b.length-8)return false;
 let pos=12,canvas=null,frame=null,flags=0,profile=false,alpha=false,exif=false,xmp=false;
 while(pos<b.length){
  if(pos+8>b.length)return false;
  const kind=b.toString('ascii',pos,pos+4),size=b.readUInt32LE(pos+4),start=pos+8,end=start+size,next=end+(size&1);
  if(size===0||next>b.length||(size&1)&&b[end]!==0)return false;
  if(kind==='VP8X'){
   // VP8X must be first; reserved bits/bytes and animation are forbidden.
   if(pos!==12||size!==10||b[start]&0xc3||b[start+1]||b[start+2]||b[start+3])return false;
   flags=b[start];canvas={w:b.readUIntLE(start+4,3)+1,h:b.readUIntLE(start+7,3)+1};
   if(canvas.w!==canvas.h||canvas.w<128||canvas.w>1024)return false;
  }else if(kind==='ICCP'){
   if(!canvas||!(flags&0x20)||profile||alpha||frame)return false;profile=true;
  }else if(kind==='ALPH'){
   if(!canvas||!(flags&0x10)||alpha||frame||size<2||b[start]&0xc0||(b[start]&3)>1||((b[start]>>>4)&3)>1)return false;alpha=true;
  }else if(kind==='VP8 '||kind==='VP8L'){
   if(frame||exif||xmp||(!canvas&&pos!==12)||canvas&&(!!(flags&0x20)!==profile))return false;
   let w,h,losslessAlpha=false;
   if(kind==='VP8 '){
    if(size<10||b[start]&1||b[start+3]!==0x9d||b[start+4]!==1||b[start+5]!==0x2a)return false;
    w=b.readUInt16LE(start+6)&0x3fff;h=b.readUInt16LE(start+8)&0x3fff;
   }else{
    if(alpha||size<5||b[start]!==0x2f)return false;
    const bits=b.readUInt32LE(start+1);if(bits>>>29)return false;
    w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1;losslessAlpha=!!(bits&0x10000000);
   }
   if(w!==h||w<128||w>1024||canvas&&(canvas.w!==w||canvas.h!==h))return false;
   if(canvas&&!!(flags&0x10)!==(alpha||losslessAlpha))return false;
   frame={w,h};
  }else if(kind==='EXIF'){
   if(!canvas||!frame||!(flags&8)||exif)return false;exif=true;
  }else if(kind==='XMP '){
   if(!canvas||!frame||!(flags&4)||xmp)return false;xmp=true;
  }else return false;
  pos=next;
 }
 return !!frame&&pos===b.length&&(!canvas||(!!(flags&0x20)===profile&&!!(flags&8)===exif&&!!(flags&4)===xmp));
}
function checkedManifest(raw,ids){if(!raw||raw.schema!==1||!raw.items||typeof raw.items!=='object'||Array.isArray(raw.items)||Object.keys(raw.items).length>ids.size||Object.entries(raw.items).some(([id,sha])=>!ids.has(id)||typeof sha!=='string'||!SHA.test(sha)))throw Error('INVALID_MANIFEST');return raw;}
export function createImageHandler({storeFor,sessionFor,ids}){
 async function read(s){const doc=await s.getWithMetadata(KEY,readOptions);if(!doc)return {doc:null,data:{schema:1,items:{}}};if(!doc.etag)throw Error('INVALID_MANIFEST');return {doc,data:checkedManifest(doc.data,ids)};}
 return async request=>{
  let session;try{session=sessionFor(request);}catch{return reply({ok:false,error:'AUTH_UNAVAILABLE'},503);}
  if(!session||!['admin','player'].includes(session.role))return reply({ok:false,error:'AUTH_REQUIRED'},401);
  const u=new URL(request.url),id=u.searchParams.get('id')||'';
  try{
   if(request.method==='GET'){
    const s=storeFor(),{data}=await read(s);
    if(!id)return reply({ok:true,items:data.items});
    if(!ID.test(id)||!ids.has(id))return reply({ok:false,error:'UNKNOWN_ID'},404);
    const sha=data.items[id];if(!sha||u.searchParams.get('v')!==sha)return reply({ok:false,error:'IMAGE_NOT_FOUND'},404);
    const body=await s.get('art/'+sha,{type:'arrayBuffer',consistency:'strong'});if(!body||hash(Buffer.from(body))!==sha||!validWebp(Buffer.from(body)))return reply({ok:false,error:'IMAGE_UNCONFIRMED'},503);
    return new Response(body,{headers:{'content-type':'image/webp','content-length':String(body.byteLength),'cache-control':'private, max-age=86400, immutable','x-content-type-options':'nosniff'}});
   }
   if(request.method!=='POST')return reply({ok:false,error:'METHOD_NOT_ALLOWED'},405);
   if(session.role!=='admin')return reply({ok:false,error:'ADMIN_REQUIRED'},403);
   if(request.headers.get('origin')!==u.origin||request.headers.get('x-sira-art-image')!=='V109'||request.headers.get('sec-fetch-site')==='cross-site')return reply({ok:false,error:'ORIGIN_REQUIRED'},403);
   if(!ID.test(id)||!ids.has(id))return reply({ok:false,error:'UNKNOWN_ID'},400);
   const expected=request.headers.get('x-sira-image-expected');
   if(expected!=='none'&&(!expected||!SHA.test(expected)))return reply({ok:false,error:'EXPECTED_IMAGE_REQUIRED'},400);
   if(request.headers.get('content-type')!=='image/webp')return reply({ok:false,error:'WEBP_REQUIRED'},415);
   if(Number(request.headers.get('content-length')||0)>IMAGE_LIMIT)return reply({ok:false,error:'IMAGE_TOO_LARGE'},413);
   const reader=request.body?.getReader();if(!reader)return reply({ok:false,error:'EMPTY_IMAGE'},400);
   const chunks=[];let total=0;try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>IMAGE_LIMIT){await reader.cancel();return reply({ok:false,error:'IMAGE_TOO_LARGE'},413);}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const bytes=Buffer.concat(chunks,total);if(!validWebp(bytes))return reply({ok:false,error:'INVALID_WEBP'},422);
   const sha=hash(bytes),s=storeFor(),key='art/'+sha;
   // Inspect the mapping before writing bytes, then compare again on every CAS.
   let prior=await read(s);
   if(prior.data.items[id]!==sha&&(prior.data.items[id]||'none')!==expected)return reply({ok:false,error:'IMAGE_CHANGED'},409);
   await s.set(key,Uint8Array.from(bytes).buffer,{onlyIfNew:true,metadata:{contentType:'image/webp'}});
   const saved=await s.get(key,{type:'arrayBuffer',consistency:'strong'});if(!saved||hash(Buffer.from(saved))!==sha)throw Error('IMAGE_UNCONFIRMED');
   for(let i=0;i<5;i++){
    if(i>0)prior=await read(s);
    if(prior.data.items[id]===sha)return reply({ok:true,id,sha,status:'unchanged'});
    if((prior.data.items[id]||'none')!==expected)return reply({ok:false,error:'IMAGE_CHANGED'},409);
    const data={schema:1,items:{...prior.data.items,[id]:sha}};
    const r=await s.setJSON(KEY,data,prior.doc?{onlyIfMatch:prior.doc.etag}:{onlyIfNew:true});
    if(r?.modified===false)continue;
    const fresh=await read(s);if(fresh.data.items[id]===sha)return reply({ok:true,id,sha,status:'saved'});
    if(r?.modified!==true)throw Error('IMAGE_UNCONFIRMED');
   }
   return reply({ok:false,error:'IMAGE_UNCONFIRMED'},503);
  }catch(e){console.warn('ART_IMAGE_V109',String(e?.message||e).slice(0,100));return reply({ok:false,error:'IMAGE_UNCONFIRMED'},503);}
 };
}
