// Release policy is separate from eligibility. This module never activates the catalog.
import {randomInt,createHash} from 'node:crypto';
import {artifacts,byArtifactId} from '../_shared/_artifact-catalog-v492.mjs';
import {C8_SPEC} from '../_shared/_lotta-stock-v495c8.mjs';
import {CATALOG} from './catalog.mjs';
const tiers={weak:'Слабый',medium:'Средний',strong:'Сильный'};
const allowed=new Set(['Разрешено','Разрешено владельцем']);
export const TEST_POLICY=Object.freeze({version:'sandbox-v110-1',testOnly:true,mix:Object.freeze({weak:1,medium:1,strong:1})});
export const MAX_DRAWS=100;
export function fail(code){throw Object.assign(Error(code),{code});}
export function pools(policy){
 if(!policy||typeof policy.version!=='string'||!policy.mix||Object.keys(policy.mix).sort().join(',')!=='medium,strong,weak'||Object.values(policy.mix).some(n=>!Number.isSafeInteger(n)||n<0||n>10000))fail('RULES_INVALID');
 const out={weak:[],medium:[],strong:[]};
 for(const a of artifacts){
  if(!allowed.has(a.details['Допуск к случайному выпадению (решение)'])||(!policy.testOnly&&a.activeDrop!==true))continue;
  const t=Object.keys(tiers).find(k=>tiers[k]===a.rarity&&a.details['Пул редкости (назначение)']==='POOL-'+k.toUpperCase());
  const spec=C8_SPEC.get(a.id), repeat=a.details['Повторное получение'];
  if(!t||!spec||!['Один экземпляр одновременно','Разрешить несколько экземпляров','Один раз за всё время'].includes(repeat))continue;
  out[t].push({id:a.id,cap:spec.cap,once:repeat==='Один раз за всё время'});
 }
 return out;
}
export const skuPool=id=>id.startsWith('mix-')?'mix':id.startsWith('artifact-')?id.slice(9):null;
export const isPack=id=>CATALOG.some(i=>i.id===id&&i.kind==='wheel');
export function drawPlan({order,inventory,ever,policy=TEST_POLICY,random=randomInt}){
 const ps=pools(policy),qty=new Map(),seen=new Set(ever),draws=[],groups=new Map();let distinct=0;
 for(const x of inventory){if(!C8_SPEC.has(x.catalogId)||!Number.isSafeInteger(x.quantity)||x.quantity<0||qty.has(x.catalogId))fail('INVENTORY_INVALID');if(x.quantity){qty.set(x.catalogId,x.quantity);distinct++;}}
 const count=order.items.reduce((n,x)=>n+(CATALOG.find(i=>i.id===x.id)?.quantity||0)*x.quantity,0);
 if(count<1||count>MAX_DRAWS||order.items.some(x=>!isPack(x.id)))fail('CART_LIMIT');
 function pick(n){const i=random(n);if(!Number.isSafeInteger(i)||i<0||i>=n)fail('RNG_INVALID');return i;}
 for(const line of order.items){
  const product=CATALOG.find(x=>x.id===line.id),pool=skuPool(line.id);
  for(let j=0;j<product.quantity*line.quantity;j++){
   const eligible={};for(const t of Object.keys(tiers))eligible[t]=ps[t].filter(x=>(qty.get(x.id)||0)<x.cap&&(!x.once||!seen.has(x.id))&&(qty.has(x.id)||distinct<276));
   let t=pool;
   if(pool==='mix'){
    const candidates=Object.keys(tiers).filter(k=>eligible[k].length&&policy.mix[k]>0);
    const total=candidates.reduce((n,k)=>n+policy.mix[k],0);if(!total)fail('NO_ELIGIBLE_ITEMS');
    let r=pick(total);t=candidates.find(k=>{r-=policy.mix[k];return r<0;});
   }
   if(!eligible[t]?.length)fail('NO_ELIGIBLE_ITEMS');
   const id=eligible[t][pick(eligible[t].length)].id;
   if(!qty.has(id))distinct++;qty.set(id,(qty.get(id)||0)+1);seen.add(id);draws.push(id);groups.set(id,(groups.get(id)||0)+1);
  }
 }
 return {policy:policy.version,draws,grants:[...groups].map(([catalogId,quantity])=>({id:'C9-'+createHash('sha256').update('shop-v110/'+order.id+'/'+catalogId).digest('hex').slice(0,32),type:'grant',catalogId,quantity}))};
}
export function poolSummary(policy){return Object.fromEntries(Object.entries(pools(policy)).map(([k,v])=>[k,v.length]));}
export function rewardView(id,quantity){const a=byArtifactId.get(id);if(!a)fail('UNKNOWN_ARTIFACT');return {catalogId:id,name:a.name,rarity:a.rarity,category:a.category,quantity};}
