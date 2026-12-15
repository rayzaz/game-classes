import {json,readSession} from './_shared/_auth.mjs';
import {gasRead} from './admin-inventory-review-v495c4.mjs';
import {createReviewRepository,STORE_NAME,exact,ownerOk} from './_shared/_inventory-review-decisions-v495c6.mjs';
async function openStore(){const {getStore}=await import('@netlify/blobs');return getStore({name:STORE_NAME,consistency:'strong'});}
export function createHandler({session=readSession,store=openStore,readInventory=gasRead}={}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{
  const s=session(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);
  if(s.role!=='admin'||typeof s.sub!=='string'||!s.sub||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ADMIN_OR_ORIGIN_REQUIRED'},403);
  if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-review')!=='V495C6')return json({ok:false,error:'INVALID_REQUEST'},400);
  let b;try{const raw=await request.text();if(Buffer.byteLength(raw)>1024*1024)throw Error();b=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_REQUEST'},400);}
  if(!ownerOk(b?.owner)||!(['read','preview'].includes(b.action)&&exact(b,['action','owner'])||b.action==='save'&&exact(b,['action','owner','expectedVersion','decisions'])))return json({ok:false,error:'INVALID_REQUEST'},400);
  const repo=createReviewRepository(await store(),{readInventory});return json(b.action==='read'?await repo.read(b.owner):b.action==='preview'?await repo.preview(b.owner):await repo.save(b.owner,s.sub,b.expectedVersion,b.decisions));
 }catch(e){const code=typeof e?.code==='string'&&/^[A-Z_]{1,60}$/.test(e.code)?e.code:'REVIEW_STORE_FAILED';return json({ok:false,error:code},409);}
};}
export default createHandler();
