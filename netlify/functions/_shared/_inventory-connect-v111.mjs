// Create a mixed-inventory ledger without importing any unselected legacy rows.
// Uses the existing C10 preview/apply contract; no Apps Script changes.
import {c9owner} from './_artifact-stock-service-v495c9.mjs';
import {c9eq} from './_artifact-stock-v495c9.mjs';
const HEX=/^[a-f0-9]{64}$/;
const fail=code=>{throw Object.assign(Error(code),{code});};
const assert=(x,code)=>{if(!x)fail(code);};
const options={type:'json',consistency:'strong'};
const key=(owner,hash)=>'connect-only/'+owner+'/'+hash;
export function pendingSnapshot(owner,report,journal){
 assert(c9owner(owner)&&report?.summary?.owner===owner&&HEX.test(report.summary.sourceRevision)&&Array.isArray(report.rows)&&report.rows.length>0&&report.rows.length<=300&&new Set(report.rows.map(r=>r.cell)).size===report.rows.length&&Number.isSafeInteger(journal?.version)&&journal.version>=0,'C111_SOURCE_INVALID');
 // Transient pending decisions suppress C10 automatic adoption of exact names.
 // They are NOT saved to the approval journal and cannot change personal choices.
 return {version:journal.version,decisions:report.rows.map(r=>({owner,revision:report.summary.sourceRevision,cell:r.cell,area:r.area,raw:r.raw,quantity:r.quantity,kind:'pending',catalogId:null,proposedQuantity:null,note:''}))};
}
export function createConnectOnly({store,readInventory,readJournal,serviceFor}){
 const validate=(owner,hash,d)=>{assert(d?.owner===owner&&d.planHash===hash&&typeof d.recovery==='boolean'&&Number.isSafeInteger(d.selectedCount)&&d.selectedCount>=0&&(d.recovery||d.selectedCount===0)&&d.snapshot&&Number.isSafeInteger(d.snapshot.version)&&Array.isArray(d.snapshot.decisions)&&d.snapshot.decisions.length<=300&&d.snapshot.decisions.every(x=>x.owner===owner&&x.kind==='pending'&&x.catalogId===null),'C111_PLAN_INVALID');return d;};
 return {
  async prepare(owner){
   assert(c9owner(owner),'C111_OWNER_INVALID');const current=await serviceFor().read(owner);if(current.active)return {ok:true,owner,active:true,view:current};
   const report=await readInventory(owner),journal=await readJournal(owner);
   const snapshot=pendingSnapshot(owner,report,journal);
   const p=await serviceFor(async()=>snapshot).previewLegacy(owner);
   if(p.active)return {ok:true,owner,active:true,view:await serviceFor().read(owner)};
   assert(p?.owner===owner&&p.active===false,'C111_PLAN_INVALID');
   const recovery=p.recovery===true,hash=recovery?p.planHash:p.plan?.planHash;
   assert(HEX.test(hash)&& (recovery?Number.isSafeInteger(p.selectedCount)&&p.selectedCount>=0:p.plan?.selected?.length===0&&p.plan.retained?.length===report.rows.length&&p.plan.sourceRevision===report.summary.sourceRevision),'C111_UNEXPECTED_IMPORT');
   const d={owner,planHash:hash,recovery,selectedCount:recovery?p.selectedCount:0,snapshot};
   const k=key(owner,hash),prior=await store.get(k,options);
   if(!prior){try{await store.setJSON(k,d,{onlyIfNew:true});}catch{/* strong readback confirms whether saved */}}
   const saved=validate(owner,hash,await store.get(k,options));
   // A recovery may be observed after a zero-import plan was already saved.
   assert(saved.recovery||saved.selectedCount===0,'C111_PLAN_INVALID');
   if(!recovery)assert(!saved.recovery&&c9eq(saved.snapshot,snapshot),'C111_PLAN_CHANGED');
   return {ok:true,owner,active:false,planHash:hash,recovery,selectedCount:d.selectedCount};
  },
  async apply(owner,hash,actor){
   assert(c9owner(owner)&&HEX.test(hash),'C111_PLAN_INVALID');
   const current=await serviceFor().read(owner);if(current.active)return current;
   const d=validate(owner,hash,await store.get(key(owner,hash),options));
   // GAS recomputes the plan hash against the current inventory before mutation.
   // A lost response after commit is recovered via C10's existing receipt ledger.
   const result=await serviceFor(async()=>d.snapshot).activateLegacy(owner,hash,actor);
   assert(result?.owner===owner&&result.active===true&&result.sync?.pending===0&&result.sync?.status==='synced','C111_CONNECTION_UNCONFIRMED');
   return result;
  }
 };
}
export function createConnectHandler({sessionFor,connectFor,json}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{const s=sessionFor(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);if(s.role!=='admin'||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ADMIN_OR_ORIGIN_REQUIRED'},403);
 if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-connect')!=='V111')return json({ok:false,error:'INVALID_HEADERS'},400);
 const raw=await request.text();if(raw.length>512)return json({ok:false,error:'INVALID_REQUEST'},400);
 let b;try{b=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_REQUEST'},400);}
 if(!b||!c9owner(b.owner)||!['prepare','apply'].includes(b.action)||Object.keys(b).sort().join(',')!==(b.action==='prepare'?'action,owner':'action,owner,planHash')||b.action==='apply'&&!HEX.test(b.planHash))return json({ok:false,error:'INVALID_REQUEST'},400);
 const api=connectFor();return json(b.action==='prepare'?await api.prepare(b.owner):await api.apply(b.owner,b.planHash,String(s.sub||s.login||'admin').slice(0,200)));
 }catch(e){const error=[e?.code,e?.message].find(x=>typeof x==='string'&&/^[A-Z0-9_]{1,60}$/.test(x))||'C111_CONNECTION_UNCONFIRMED';return json({ok:false,error},409);}
};}
