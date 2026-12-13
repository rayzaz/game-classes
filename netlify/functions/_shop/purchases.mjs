import {createHash,timingSafeEqual} from 'node:crypto';
import {CATALOG} from './catalog.mjs';
const CID=/^[a-z0-9][a-z0-9_-]{0,99}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const opts={type:'json',consistency:'strong'};
const KEY='purchases-v1';
const LIMIT=1000;
const dates=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function validateSnapshot(input,now=Date.now()){
 if(!input||input.schemaVersion!==1||!dates(input.observedAt)||Date.parse(input.observedAt)>now+60000||!Array.isArray(input.records)||input.records.length>LIMIT)throw Error('Invalid snapshot');
 const seen=new Set(),orders=new Map(),records=input.records.map(r=>{
  const i=CATALOG.findIndex(x=>x.id===r?.sku),item=CATALOG[i];
  if(!item||typeof r.characterId!=='string'||!CID.test(r.characterId)||typeof r.orderId!=='string'||!UUID.test(r.orderId)||r.id!==`grant_${r.orderId}_${i+1}`||seen.has(r.id)||!dates(r.purchasedAt)||Date.parse(r.purchasedAt)>Date.parse(input.observedAt)+60000||!Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>99||r.units!==r.quantity*item.quantity)throw Error('Invalid grant');
  const owner=[r.characterId,r.purchasedAt];if(orders.has(r.orderId)&&!same(orders.get(r.orderId),owner))throw Error('Inconsistent order');orders.set(r.orderId,owner);
  seen.add(r.id);return {id:r.id,orderId:r.orderId,characterId:r.characterId,sku:r.sku,purchasedAt:r.purchasedAt,quantity:r.quantity,units:r.units};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 const snap={schemaVersion:1,observedAt:input.observedAt,records};return {...snap,version:digest(snap)};
}
export function ownPurchases(snapshot,session){
 if(!session||!['admin','player'].includes(session.role)||typeof session.cid!=='string'||!CID.test(session.cid))return {linked:false,items:[]};
 const records=validateSnapshot(snapshot).records;
 return {linked:true,items:records.filter(r=>r.characterId===session.cid).sort((a,b)=>Date.parse(b.purchasedAt)-Date.parse(a.purchasedAt)||a.id.localeCompare(b.id)).map(({characterId,...r})=>({...r,name:CATALOG.find(i=>i.id===r.sku).name,kind:CATALOG.find(i=>i.id===r.sku).kind}))};
}
export async function publishSnapshot(store,snap){
 for(let i=0;i<5;i++){
  const old=await store.getWithMetadata(KEY,opts);
  if(old){
   const prior=validateSnapshot(old.data);
   if(prior.version!==old.data.version||!old.etag)throw Error('Invalid stored snapshot');
   if(Date.parse(prior.observedAt)>Date.parse(snap.observedAt))return {status:'superseded',snapshot:prior};
   if(prior.version===snap.version)return {status:'unchanged',snapshot:prior};
   if(prior.observedAt===snap.observedAt)throw Error('Conflicting snapshot');
   const next=new Map(snap.records.map(r=>[r.id,r]));
   if(prior.records.some(r=>!same(r,next.get(r.id))))throw Error('Existing purchase changed or removed');
  }
  const write=await store.setJSON(KEY,snap,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
  if(write?.modified===false)continue;
  if(write?.modified!==true)throw Error('Unconfirmed write');
  const saved=await store.get(KEY,opts);if(saved?.version===snap.version)return {status:'applied',snapshot:snap};
  if(saved&&Date.parse(saved.observedAt)>Date.parse(snap.observedAt))return {status:'superseded',snapshot:validateSnapshot(saved)};
  throw Error('Readback failed');
 }
 throw Error('Conflict');
}
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export function createPurchasesHandler({storeFor,sessionFor,secretFor}){
 return async request=>{
  if(request.method==='POST'){
   const a=Buffer.from(String(secretFor()||'').trim()),b=Buffer.from(String(request.headers.get('x-character-sync-secret')||'').trim());
   if(a.length<24||a.length!==b.length||!timingSafeEqual(a,b))return reply({ok:false,error:'Unauthorized'},401);
   try{
    const raw=await request.text();if(Buffer.byteLength(raw)>500000)return reply({ok:false,error:'Snapshot too large'},413);
    const snap=validateSnapshot(JSON.parse(raw));const result=await publishSnapshot(storeFor(),snap);
    return reply({ok:true,status:result.status,count:result.snapshot.records.length,observedAt:result.snapshot.observedAt});
   }catch{return reply({ok:false,error:'Список покупок не принят'},422);}
  }
  if(request.method!=='GET')return reply({ok:false,error:'Method not allowed'},405);
  let session;try{session=sessionFor(request);}catch{return reply({ok:false,error:'Авторизация недоступна'},503);}
  if(!session)return reply({ok:false,error:'Войдите на сайт'},401);
  if(!['admin','player'].includes(session.role))return reply({ok:false,error:'Нет доступа'},403);
  if(!session.cid||!CID.test(session.cid))return reply({ok:true,linked:false,items:[],fulfillmentEnabled:false});
  try{
   const saved=await storeFor().get(KEY,opts);if(!saved)throw Error('Not published');
   const checked=validateSnapshot(saved);if(checked.version!==saved.version)throw Error('Invalid snapshot');
   const own=ownPurchases(checked,session);return reply({ok:true,linked:own.linked,characterId:session.cid,items:own.items.filter(item=>item.kind==='wheel'),fulfillmentEnabled:false});
  }catch{return reply({ok:false,error:'Не удалось загрузить покупки. Попробуйте позже.'},503);}
 };
}
