import {CATALOG, CATALOG_VERSION, quoteCart} from './catalog.mjs';
import {validateStarCommand,buildSignedEnvelope,parseGoogleResult} from '../_bank-stars-v2/operation-core.mjs';
// Immutable wire format. Never reorder or edit these v1 codes/prices after activation.
export const ORDER_PREFIX='Магазин S49.1 | ';
export const ORDER_SKUS=Object.freeze(['potion-bag','pet-combat','pet-mount','pet-helper','repair','teleport-stone','wild-library','artifact-weak','artifact-medium','artifact-strong','mix-small','mix-medium','mix-large']);
const V1_PRICES=[200,1000,2300,300,200,1840,1700,230,500,850,1400,2800,5600];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CID=/^[a-z0-9][a-z0-9_-]{0,99}$/;
export function prepareQuote(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='catalogVersion,items,requestId')throw Error('Некорректный заказ');
 if(body.catalogVersion!==CATALOG_VERSION||typeof body.requestId!=='string'||!UUID.test(body.requestId))throw Error('Обновите каталог или номер заказа');
 if(CATALOG.length!==ORDER_SKUS.length||ORDER_SKUS.some((id,i)=>CATALOG.find(x=>x.id===id)?.price!==V1_PRICES[i]))throw Error('Несовместимая версия цен');
 const q=quoteCart(body.items);
 if(!q.items.length||q.total>1_000_000)throw Error('Пустой или слишком большой заказ');
 const items=q.items.slice().sort((a,b)=>ORDER_SKUS.indexOf(a.id)-ORDER_SKUS.indexOf(b.id));
 const reason=ORDER_PREFIX+items.map(x=>`${ORDER_SKUS.indexOf(x.id)+1}:${x.quantity}`).join(',');
 return {orderId:body.requestId,items,total:q.total,artifactDraws:q.artifactDraws,reason};
}
export function preparePurchase(body,session){
 if(!session||!['admin','player'].includes(session.role)||typeof session.cid!=='string'||!CID.test(session.cid))throw Error('Нет привязанного персонажа');
 const q=prepareQuote(body);
 const command=validateStarCommand({characterId:session.cid,action:'debit',amount:q.total,requestId:q.orderId,reason:q.reason,postUrl:''});
 return {...q,characterId:session.cid,command,actor:`shop:${session.cid}`};
}
// Deliberately not connected to a live HTTP route in this stage. Bank B3 remains unchanged.
// A retry MUST use the same request ID, character, cart and price version.
export async function executePreparedPurchase(plan,{endpoint,secret,fetchImpl=fetch}={}){
 const u=new URL(endpoint);
 if(u.origin!=='https://script.google.com'||u.username||u.password||u.search||u.hash||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname))throw Error('Invalid bank endpoint');
 const envelope=buildSignedEnvelope(plan.command,plan.actor,secret);
 const res=await fetchImpl(u.href,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope),redirect:'follow',signal:AbortSignal.timeout(23000)});
 if(!res.ok)throw Error('Bank result unconfirmed');
 const raw=await res.json();
 const result=parseGoogleResult(raw);
 if(result.transactionId!=='tx_'+plan.orderId.replace(/-/g,''))throw Error('Bank transaction ID mismatch');
 return {orderId:plan.orderId,...result};
}
