import type {Decision,InventoryRow,Report} from './inventory-review-model';
import type {C9View} from '../player/ManagedStockC9';
import type {Journal} from './artifact-workspace-c107';

export type BatchKind='rebind'|'catalog'|'legacy';
export type BatchEntry={cell:string;area:string;raw:string;quantity:number|null;kind:BatchKind;catalogId:string|null};
export type BatchOp={id:string;type:'rebind';catalogId:string;quantity:number;sourceCell:string;sourceRaw:string;sourceRevision:string};
type JournalFlight={kind:'journal';decisions:Decision[];baseline:(Decision|null)[]};
type RebindFlight={kind:'rebind';op:BatchOp};
export type BatchState={owner:string;entries:BatchEntry[];done:BatchEntry[];flight:JournalFlight|RebindFlight|null;started:boolean};
type Snapshot={report:Report;stock:C9View;old:InventoryRow[]};
export type BatchAdapter={
 snapshot:()=>Promise<Snapshot>;
 readJournal:()=>Promise<Journal>;
 saveJournal:(version:number,ds:Decision[])=>Promise<Journal>;
 change:(op:BatchOp)=>Promise<C9View>;
 sync:()=>Promise<C9View>;
 connect?:()=>Promise<C9View>;
 verifyTransfer?:(op:BatchOp)=>Promise<void>;
 persist:(value:BatchState)=>void;
 onStock:(v:C9View)=>void;
 onJournal:(v:Journal)=>void;
 progress:(description:string,value:BatchState)=>void;
 id:()=>string;
 alive:()=>boolean;
 canRebind:(row:InventoryRow)=>boolean;
 validCatalog:(id:string)=>boolean;
};
export const MAX_BATCH=50;
export const emptyBatch=(owner:string):BatchState=>({owner,entries:[],done:[],flight:null,started:false});
const fail=(s:string):never=>{throw Error(s);};
const code=(e:unknown)=>e instanceof Error?e.message:String(e);
const same=(a:Decision|null|undefined,b:Decision|null|undefined)=>!a||!b?!a&&!b:([ 'owner','revision','cell','area','raw','quantity','catalogId','kind','proposedQuantity','note'] as (keyof Decision)[]).every(k=>a[k]===b[k]);
const rowMatches=(entry:BatchEntry,row:InventoryRow)=>entry.cell===row.cell&&entry.area===row.area&&entry.raw===row.raw&&entry.quantity===row.quantity;
const isEntry=(e:any)=>e&&typeof e.cell==='string'&&/^[A-Z]{2}\d{2,3}$/.test(e.cell)&&typeof e.area==='string'&&typeof e.raw==='string'&&e.raw.length<=50000&&(e.quantity===null||Number.isSafeInteger(e.quantity)&&e.quantity>0)&&['rebind','catalog','legacy'].includes(e.kind)&&(e.kind==='legacy'?e.catalogId===null:typeof e.catalogId==='string'&&/^ART-\d{4}$/.test(e.catalogId));
const decisionMatches=(d:any,e:BatchEntry,owner:string)=>d&&d.owner===owner&&d.cell===e.cell&&d.area===e.area&&d.raw===e.raw&&d.quantity===e.quantity&&d.kind===e.kind&&d.catalogId===e.catalogId&&typeof d.revision==='string'&&/^[a-f0-9]{64}$/.test(d.revision)&&d.proposedQuantity===null&&d.note==='';
export function parseBatch(raw:string,owner:string):BatchState{
 const x=JSON.parse(raw) as BatchState;
 if(!x||x.owner!==owner||!Array.isArray(x.entries)||!Array.isArray(x.done)||x.entries.length+x.done.length>MAX_BATCH||typeof x.started!=='boolean'||![...x.entries,...x.done].every(isEntry)||new Set([...x.entries,...x.done].map(e=>e.cell)).size!==x.entries.length+x.done.length)fail('BATCH_INVALID_STORAGE');
 if(x.flight!==null){
  if(!x.started||!x.flight||!['journal','rebind'].includes(x.flight.kind))fail('BATCH_INVALID_STORAGE');
  const f=x.flight;
  if(f.kind==='journal'){
   if(!Array.isArray(f.decisions)||!f.decisions.length||!Array.isArray(f.baseline)||f.baseline.length!==f.decisions.length||new Set(f.decisions.map(d=>d.cell)).size!==f.decisions.length||f.decisions.some(d=>{const e=x.entries.find(a=>a.cell===d.cell);return !e||e.kind==='rebind'||!decisionMatches(d,e,owner);})||f.baseline.some((d,i)=>d!==null&&(!d||d.owner!==owner||d.cell!==f.decisions[i].cell)))fail('BATCH_INVALID_STORAGE');
  }else{
   const o=f.op,e=x.entries.find(a=>a.cell===o?.sourceCell);
   if(!o||!e||e.kind!=='rebind'||o.type!=='rebind'||!/^C9-[a-f0-9]{32}$/.test(o.id)||! /^[a-f0-9]{64}$/.test(o.sourceRevision)||o.sourceRaw!==e.raw||o.quantity!==e.quantity||o.catalogId!==e.catalogId)fail('BATCH_INVALID_STORAGE');
  }
 }
 return x;
}
export function stageBatch(s:BatchState,e:BatchEntry):BatchState{
 if(s.flight)fail('BATCH_PENDING');
 if(!isEntry(e))fail('BATCH_INVALID_ROW');
 // Completed rows do not count toward a new draft after the run finishes.
 const done=s.entries.length?s.done:[];
 const entries=s.entries.filter(x=>x.cell!==e.cell);
 if(done.some(x=>x.cell===e.cell))fail('BATCH_ALREADY_DONE');
 if(entries.length+done.length>=MAX_BATCH)fail('BATCH_LIMIT');
 return {...s,entries:[...entries,e],done,started:false,flight:null};
}
// Only exact catalog identities or an explicitly saved, same-row catalog decision
// may be selected together. Historical guesses, ambiguous matches, and personal
// decisions are never silently selected. Protected rows require a manual choice.
export function bulkCandidates(rows:InventoryRow[],report:Report,decisions:Record<string,Decision>,ids:Set<string>,_active:boolean,canRebind:(row:InventoryRow)=>boolean):BatchEntry[]{
 const out:BatchEntry[]=[];
 for(const row of rows){
  if(!canRebind(row))continue;
  const d=decisions[row.cell],sameRow=!!d&&d.owner===report.summary.owner&&d.cell===row.cell&&d.raw===row.raw&&d.area===row.area&&d.quantity===row.quantity;
  if(d&&!sameRow)continue;
  if(d&&sameRow&&(d.kind==='legacy'||d.kind==='catalog'&&d.proposedQuantity!==null&&d.proposedQuantity!==row.quantity))continue;
  // Previously saved links can be physically transferred, including before activation.
  const id=d&&sameRow&&d.kind==='catalog'?d.catalogId:row.identity==='EXACT'&&row.catalogId&&row.candidates.every(c=>c===row.catalogId)?row.catalogId:null;
  if(!id||!ids.has(id))continue;
  const entry:BatchEntry={cell:row.cell,area:row.area,raw:row.raw,quantity:row.quantity,kind:'rebind',catalogId:id};
  if(isEntry(entry))out.push(entry);
 }
 return out;
}
export function bulkStage(s:BatchState,candidates:BatchEntry[]):BatchState{
 if(s.flight)fail('BATCH_PENDING');
 let next=s;
 for(const candidate of candidates){
  if(next.entries.some(e=>e.cell===candidate.cell)||next.entries.length&&next.done.some(e=>e.cell===candidate.cell))continue;
  if(next.entries.length+(next.entries.length?next.done.length:0)>=MAX_BATCH)break;
  next=stageBatch(next,candidate);
 }
 return next;
}
export function promoteCatalogEntries(s:BatchState,rows:InventoryRow[],canRebind:(row:InventoryRow)=>boolean):BatchState{
 if(s.flight)return s;
 return {...s,entries:s.entries.map(e=>e.kind==='catalog'&&rows.some(r=>rowMatches(e,r)&&canRebind(r))?{...e,kind:'rebind'}:e)};
}
export function removeBatch(s:BatchState,cell:string):BatchState{
 if(s.flight)fail('BATCH_PENDING');
 return {...s,entries:s.entries.filter(e=>e.cell!==cell)};
}
const retriable=new Set(['STALE_REVIEW_VERSION','REVIEW_SAVE_UNCONFIRMED','REVIEW_STORE_FAILED','REQUEST_TIMEOUT','Failed to fetch','Load failed']);
const journalRejected=new Set(['SOURCE_CHANGED','SOURCE_ROW_CHANGED','INVALID_DECISION','INVALID_DECISIONS','MIXED_SOURCE_REVISIONS','REVIEW_JOURNAL_FULL','INVALID_REQUEST','AUTH_REQUIRED','ADMIN_OR_ORIGIN_REQUIRED']);
// These errors are explicitly returned before a C9 change is accepted. Timeout,
// CAS uncertainty, pending, and lock contention retain the original flight.
const rebindRejected=new Set(['C9_CATALOG_LIMIT','C9_INSUFFICIENT_AVAILABLE','C9_NO_EQUIPMENT_SLOT','C9_NOT_EQUIPPED','C10_LEGACY_ID_REVIEW','C106_SOURCE_CHANGED','C106_SPECIAL_ROW','C106_EQUIPMENT_REVIEW','C106_LEGACY_REQUIRED','C106_ALREADY_MANAGED','C106_INVALID_REBIND','C106_REBIND_COLLISION','C9_ROW_UNSAFE','C9_NOT_ACTIVATED','C9_RESERVE_CLEANUP','C9_JOURNAL_FULL','C9_REVIEW_REQUIRED','C9_INVALID_OP','ADMIN_REQUIRED']);
export async function runBatch(initial:BatchState,a:BatchAdapter):Promise<BatchState>{
 let s=initial;
 const live=()=>{if(!a.alive())fail('BATCH_PAUSED');};
 const persist=(next:BatchState)=>{live();a.persist(next);s=next;};
 const progress=(message:string)=>{live();a.progress(message,s);};
 const finish=(cells:string[])=>{const set=new Set(cells);const confirmed=s.entries.filter(e=>set.has(e.cell));persist({...s,entries:s.entries.filter(e=>!set.has(e.cell)),done:[...s.done,...confirmed],flight:null});};
 const fresh=async()=>{live();const v=await a.snapshot();live();if(v.report.summary.owner!==s.owner||v.stock.owner!==s.owner)fail('BATCH_WRONG_OWNER');return v;};
 const row=(e:BatchEntry,v:Snapshot)=>{const r=v.old.find(x=>rowMatches(e,x));if(!r)fail('BATCH_ROW_CHANGED '+e.cell);return r!;};
 const assertJournal=(v:Journal)=>{live();if(v.owner!==s.owner||!Number.isSafeInteger(v.version)||v.version<0)fail('BATCH_WRONG_OWNER');return v;};
 if(!s.entries.length)return s;
 persist({...s,started:true});
 while(s.entries.length){
  live();
  if(!s.flight){
   const ds=s.entries.filter(e=>e.kind!=='rebind');
   if(ds.length){
    progress('Проверяем строки перед сохранением решений');
    const v=await fresh();if(v.stock.sync?.pending)fail('BATCH_STOCK_NOT_READY');
    const decisions:Decision[]=ds.map(e=>{row(e,v);if(e.catalogId&&!a.validCatalog(e.catalogId))fail('BATCH_CATALOG_CHANGED '+e.cell);return {owner:s.owner,revision:v.report.summary.sourceRevision,cell:e.cell,area:e.area,raw:e.raw,quantity:e.quantity,kind:e.kind==='legacy'?'legacy':'catalog',catalogId:e.catalogId,proposedQuantity:null,note:''};});
    const j=assertJournal(await a.readJournal());
    persist({...s,flight:{kind:'journal',decisions,baseline:decisions.map(d=>j.decisions.find(x=>x.cell===d.cell)||null)}});
   }else{
    const e=s.entries[0];progress('Проверяем исходную строку '+e.cell);
    let v=await fresh();let r=row(e,v);
    if(!a.canRebind(r)||!e.catalogId||!a.validCatalog(e.catalogId)||e.quantity===null)fail('BATCH_ROW_UNSAFE '+e.cell);
    if(!v.stock.active){
     const connect=a.connect; if(!connect)throw Error('BATCH_STOCK_NOT_READY');
     progress('Подключаем инвентарь без переноса остальных записей');
     const connected=await connect();live();if(connected.owner!==s.owner||!connected.active||connected.sync?.pending||connected.sync?.status!=='synced')fail('BATCH_STOCK_NOT_READY');
     a.onStock(connected);v=await fresh();r=row(e,v);
    }
    if(!v.stock.active||!v.stock.stock||v.stock.sync?.pending||v.stock.sync?.status!=='synced'||v.stock.stock.operations>=v.stock.stock.limit)fail('BATCH_STOCK_NOT_READY');
    if(!a.canRebind(r)||!e.catalogId||!a.validCatalog(e.catalogId)||e.quantity===null)fail('BATCH_ROW_UNSAFE '+e.cell);
    // Persist the exact request, including the freshly read inventory revision, before sending.
    const op:BatchOp={id:a.id(),type:'rebind',catalogId:e.catalogId!,quantity:e.quantity!,sourceCell:e.cell,sourceRaw:e.raw,sourceRevision:v.report.summary.sourceRevision};
    persist({...s,flight:{kind:'rebind',op}});
   }
  }
  const f=s.flight!;
  if(f.kind==='journal'){
   let confirmed:Journal|null=null;
   for(let i=0;i<3;i++){
    progress('Сохраняем '+f.decisions.length+' решений одним запросом');
    const j=assertJournal(await a.readJournal());
    const current=f.decisions.map(d=>j.decisions.find(x=>x.cell===d.cell)||null);
    if(f.decisions.every((d,k)=>same(d,current[k]))){confirmed=j;break;}
    if(current.some((d,k)=>!same(d,f.baseline[k])&&!same(d,f.decisions[k]))){persist({...s,flight:null});fail('BATCH_JOURNAL_CONFLICT');}
    try{
     const v=assertJournal(await a.saveJournal(j.version,f.decisions));
     if(f.decisions.every(d=>same(d,v.decisions.find(x=>x.cell===d.cell)))){confirmed=v;break;}
     // Re-read on an unconfirmed response, including the last try.
     progress('Проверяем подтверждение журнала');
    }catch(e){const c=code(e);if(journalRejected.has(c)){persist({...s,flight:null});throw e;}if(!retriable.has(c))throw e;}
   }
   if(!confirmed){const j=assertJournal(await a.readJournal());if(f.decisions.every(d=>same(d,j.decisions.find(x=>x.cell===d.cell))))confirmed=j;}
   if(!confirmed)fail('REVIEW_SAVE_UNCONFIRMED');
   finish(f.decisions.map(d=>d.cell));a.onJournal(confirmed!);progress('Решения сохранены');
  }else{
   const o=f.op;progress('Переносим '+o.sourceCell+' → '+o.catalogId+' × '+o.quantity);
   let v:C9View;
   try{v=await a.change(o);}catch(e){const c=code(e);if(rebindRejected.has(c))persist({...s,flight:null});throw e;}
   live();if(v.owner!==s.owner||!v.active||!v.stock||!v.sync)fail('BATCH_WRONG_OWNER');a.onStock(v);
   if(v.sync?.pending){progress('Ждём подтверждения Google Таблицы: '+o.sourceCell);v=await a.sync();live();if(v.owner!==s.owner||!v.active||!v.stock||!v.sync)fail('BATCH_WRONG_OWNER');a.onStock(v);}
   if(!v.sync||v.sync.pending||v.sync.status!=='synced')fail('BATCH_WAITING_CONFIRMATION');
   if(a.verifyTransfer){progress('Сверяем запись в Google Таблице: '+o.sourceCell);await a.verifyTransfer(o);live();}
   finish([o.sourceCell]);progress('Перенос подтверждён: '+o.sourceCell);
  }
 }
 return s;
}
