// Durable order orchestration. No production bank or inventory endpoint is called here.
import {preparePurchase} from './checkout.mjs';
import {CATALOG_VERSION} from './catalog.mjs';
import {drawPlan,isPack,MAX_DRAWS,rewardView,TEST_POLICY,fail} from './drop-v110.mjs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const readOpts={type:'json',consistency:'strong'};
export async function loadDoc(store,key,initial){const c=await store.getWithMetadata(key,readOpts);if(c===null)return {data:initial,etag:null};if(!c||!c.etag||!c.data)fail('STORE_UNCONFIRMED');return c;}
export async function saveDoc(store,key,c,data){const r=await store.setJSON(key,data,c.etag?{onlyIfMatch:c.etag}:{onlyIfNew:true});if(r?.modified===false)return false;if(r?.modified!==true)fail('STORE_UNCONFIRMED');return true;}
export async function updateDoc(store,key,initial,fn){for(let n=0;n<8;n++){const c=await loadDoc(store,key,initial);const next=await fn(c.data);if(next===c.data)return next;if(await saveDoc(store,key,c,next))return next;}fail('CONFLICT_RETRY');}
const pending=o=>['charging','opening'].includes(o.phase);
export function createShopEngine({store,owner,bank,stock,policy=TEST_POLICY,random,now=()=>new Date().toISOString()}){
 const key='orders/'+owner,initial={schema:1,orders:[]};
 const read=async()=>{const s=(await loadDoc(store,key,initial)).data;if(s.schema!==1||!Array.isArray(s.orders))fail('ORDERS_INVALID');return s;};
 const edit=fn=>updateDoc(store,key,initial,s=>{if(s.schema!==1||!Array.isArray(s.orders))fail('ORDERS_INVALID');return fn(s);});
 const session={role:'admin',cid:owner};
 const plan=body=>{let p;try{p=preparePurchase(body,session);}catch{fail('INVALID_CART');}if(p.artifactDraws<1||p.artifactDraws>MAX_DRAWS||p.items.some(x=>!isPack(x.id)))fail('CART_LIMIT');return p;};
 const canonical=(p)=>({catalogVersion:CATALOG_VERSION,requestId:p.orderId,items:p.items.map(({id,quantity})=>({id,quantity}))});
 function lookup(s,id){const o=s.orders.find(o=>o.id===id);if(!o)fail('ORDER_NOT_FOUND');return o;}
 function replace(s,o){return {...s,orders:s.orders.map(x=>x.id===o.id?o:x)};}
 async function buy(body){
  const p=plan(body),request=canonical(p);
  const s=await edit(s=>{const prior=s.orders.find(o=>o.id===p.orderId);if(prior){if(!same(prior.request,request))fail('ORDER_ID_REUSED');return s;}
   if(s.orders.some(pending))fail('ORDER_PENDING');if(s.orders.length>=150)fail('TEST_ORDER_LIMIT');
   return {...s,orders:[...s.orders,{id:p.orderId,request,phase:'charging',amount:p.total,units:p.artifactDraws,createdAt:now(),payment:null,drop:null,done:0}]};});
  const o=lookup(s,p.orderId);if(o.phase!=='charging')return;
  const receipt=await bank.debit(p); // The exact same order ID is used on every retry.
  if(receipt?.status!=='declined'&&(!['applied','duplicate'].includes(receipt?.status)||receipt.transactionId!=='tx_'+o.id.replace(/-/g,'')||!Number.isSafeInteger(receipt.balanceAfter)||receipt.balanceAfter<0))fail('BANK_UNCONFIRMED');
  await edit(s=>{const current=lookup(s,o.id);if(current.phase!=='charging')return s;return replace(s,{...current,phase:receipt.status==='declined'?'declined':'paid',payment:receipt.status==='declined'?null:{transactionId:receipt.transactionId,balanceAfter:receipt.balanceAfter}});});
 }
 async function open(id){
  if(typeof id!=='string'||!UUID.test(id))fail('ORDER_NOT_FOUND');
  const s=await edit(async s=>{const o=lookup(s,id);if(o.phase==='opened'||o.phase==='opening')return s;if(o.phase!=='paid')fail('ORDER_NOT_PAID');if(s.orders.some(x=>x.id!==id&&pending(x)))fail('ORDER_PENDING');
   const inventory=await stock.read();if(inventory.pending)fail('STOCK_PENDING');
   const ever=s.orders.flatMap(x=>x.drop?.draws||[]);
   const drop=drawPlan({order:{id,items:o.request.items},inventory:inventory.items,ever,policy,random});
   return replace(s,{...o,phase:'opening',drop,done:0});});
  const o=lookup(s,id);if(o.phase==='opened')return;
  if(!o.drop||o.done>=o.drop.grants.length)fail('ORDER_INVALID');
  const op=o.drop.grants[o.done];
  // One acknowledged grant per request. Persisted results cannot reroll after retries.
  if(!await stock.grant(op))fail('STOCK_PENDING');
  await edit(s=>{const current=lookup(s,id);if(current.phase==='opened'||current.done>o.done)return s;if(current.phase!=='opening'||current.done!==o.done||!same(current.drop,o.drop))fail('ORDER_CONFLICT');
   const done=current.done+1;return replace(s,{...current,done,phase:done===current.drop.grants.length?'opened':'opening'});});
 }
 async function view(){
  const [s,b,i]=await Promise.all([read(),bank.balance(),stock.read()]);
  return {balance:b,orders:s.orders.map(o=>({id:o.id,items:o.request.items,phase:o.phase,amount:o.amount,units:o.units,createdAt:o.createdAt,done:o.done,steps:o.drop?.grants.length||0,results:o.drop?o.drop.grants.slice(0,o.done).map(g=>rewardView(g.catalogId,g.quantity)):[],drawPolicy:o.drop?.policy||null})).reverse(),inventory:i.items.filter(x=>x.quantity>0).map(x=>rewardView(x.catalogId,x.quantity))};
 }
 return {buy,open,view};
}
