// All writes are isolated in the sandbox store. No env secrets, network calls, GAS or actual bank writes.
import {createHash} from 'node:crypto';
import {CATALOG,CATALOG_VERSION} from './catalog.mjs';
import {TEST_POLICY,poolSummary,fail} from './drop-v110.mjs';
import {createShopEngine,loadDoc,updateDoc} from './orders-v110.mjs';
import {createC9Service} from '../_shared/_artifact-stock-service-v495c9.mjs';
import {c9plan,c9hash,c9replay,c9eq} from '../_shared/_artifact-stock-v495c9.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
export const SANDBOX_STORE='sira-shop-sandbox-v110';
export const INITIAL_STARS=100000;
const blankBank=()=>({balance:INITIAL_STARS,receipts:{}});
export function sandboxAdapters(store,owner){
 const bankKey='bank/'+owner,mirrorKey='sheet/'+owner,binding=sha('binding:'+owner),revision=sha('revision:'+owner);
 const bank={
  async balance(){return (await loadDoc(store,bankKey,blankBank())).data.balance;},
  async debit(p){
   const s=await updateDoc(store,bankKey,blankBank(),s=>{
    const prior=s.receipts[p.orderId];if(prior){if(!c9eq(prior.command,p.command))fail('ORDER_ID_REUSED');return s;}
    const rejected=s.balance<p.total,balance=rejected?s.balance:s.balance-p.total;
    const receipt=rejected?{status:'declined'}:{status:'applied',transactionId:'tx_'+p.orderId.replace(/-/g,''),balanceAfter:balance};
    return {balance,receipts:{...s.receipts,[p.orderId]:{command:p.command,receipt}}};
   });
   return s.receipts[p.orderId].receipt;
  }
 };
 const response=(history,receipt)=>({ok:true,owner,binding,sourceRevision:revision,ledgerExists:history.length>0,sequence:history.length,hash:c9hash(history),stacks:c9replay(history).stacks,receipt});
 const cells=Array.from({length:276},(_,i)=>'AL'+(53+i));
 async function gas(o,b){
  if(o!==owner)fail('SANDBOX_OWNER');
  const current=(await loadDoc(store,mirrorKey,{history:[]})).data.history;
  if(b.mode==='read')return response(current,null);
  if(b.binding!==binding)fail('SANDBOX_BINDING');
  if(b.mode==='plan'){
   if(b.sequence!==current.length+1||b.previousHash!==c9hash(current))fail('SANDBOX_MIRROR_CONFLICT');
   return response(current,c9plan(current,b.op,cells,[]));
  }
  if(b.mode!=='apply')fail('SANDBOX_MODE');
  const saved=await updateDoc(store,mirrorKey,{history:[]},s=>{
   const h=s.history;
   if(h.length===b.sequence&&c9eq(h.at(-1),b.receipt)&&b.previousHash===c9hash(h.slice(0,-1)))return s;
   if(h.length+1!==b.sequence||c9hash(h)!==b.previousHash||!c9eq(c9plan(h,b.op,cells,[]),b.receipt))fail('SANDBOX_MIRROR_CONFLICT');
   return {history:[...h,b.receipt]};
  });
  return response(saved.history,b.receipt);
 }
 const svc=createC9Service({store,gas,pilotReady:async()=>true});
 const stock={
  async read(){const v=await svc.read(owner);return {items:(v.stock?.items||[]).map(x=>({catalogId:x.catalogId,quantity:x.confirmedQuantity})),pending:v.sync?.pending||0};},
  async grant(op){let v=await svc.read(owner);if(!v.active)await svc.activate(owner,revision,'sandbox');v=await svc.enqueue(owner,op);if(v.sync.pending)v=await svc.sync(owner,{force:true});return v.sync?.pending===0;}
 };
 return {bank,stock};
}
export function sandboxFor(store,login){const owner='sandbox-'+sha(login).slice(0,32);return {scope:owner,engine:createShopEngine({store,owner,...sandboxAdapters(store,owner)})};}
const response=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export function createSandboxHandler({sessionFor,storeFor}){
 return async request=>{
  let s;try{s=sessionFor(request);}catch{return response({ok:false,error:'AUTH_UNAVAILABLE'},503);}
  if(!s)return response({ok:false,error:'AUTH_REQUIRED'},401);
  if(s.role!=='admin'||typeof s.sub!=='string'||!s.sub)return response({ok:false,error:'ADMIN_REQUIRED'},403);
  let body=null;if(request.method==='POST'){
   if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('x-sira-shop')!=='V110'||request.headers.get('content-type')!=='application/json')return response({ok:false,error:'INVALID_ORIGIN'},403);
   try{const raw=await request.text();if(Buffer.byteLength(raw)>4096)fail('INVALID_REQUEST');body=JSON.parse(raw);if(!body||!['buy','open'].includes(body.action)||(body.action==='buy'?Object.keys(body).sort().join(',')!=='action,request':Object.keys(body).sort().join(',')!=='action,orderId'))fail('INVALID_REQUEST');}catch{return response({ok:false,error:'INVALID_REQUEST'},400);}
  }else if(request.method!=='GET')return response({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  try{
   const {scope,engine}=sandboxFor(storeFor(),s.sub);
   if(body?.action==='buy')await engine.buy(body.request);
   if(body?.action==='open')await engine.open(body.orderId);
   return response({ok:true,testOnly:true,checkoutEnabled:false,scope,catalogVersion:CATALOG_VERSION,items:CATALOG,pools:poolSummary(TEST_POLICY),mix:TEST_POLICY.mix,...await engine.view()});
  }catch(e){const error=typeof e?.message==='string'&&/^[A-Z0-9_]{1,60}$/.test(e.message)?e.message:'TEST_UNCONFIRMED';console.warn('SHOP_SANDBOX',error);return response({ok:false,error},409);}
 };
}
