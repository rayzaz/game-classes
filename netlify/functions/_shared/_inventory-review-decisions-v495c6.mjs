// Review decisions only. Never mutates an inventory, GAS, bank or player Blob.
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {byArtifactId} from './_artifact-catalog-v492.mjs';
export const STORE_NAME='sira-inventory-review-decisions-v495c6';
const MAX_RECORDS=4096, MAX_BYTES=4*1024*1024, MAX_BATCH=300;
export const fail=code=>{throw Object.assign(Error(code),{code});};
const check=(x,code)=>{if(!x)fail(code);};
export const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&equal(Object.keys(x).sort(),[...ks].sort());
export const ownerOk=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,127}$/.test(x)&&x!=='lotta-farren';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const qty=x=>x===null||Number.isSafeInteger(x)&&x>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const str=(x,max)=>typeof x==='string'&&x.length<=max;
const actorOk=x=>str(x,256)&&x.trim().length>0;
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(sorted(v))).digest('hex');
const areas={'equipment.headNeck':['AB',40,42],'equipment.torso':['AL',40,44],'equipment.shouldersArms':['AV',40,43],'equipment.belt':['AB',45,50],'equipment.back':['AL',47,50],'equipment.legsShoes':['AV',46,50],'storage.amulets':['AL',53,328]};
const cellOk=(area,cell)=>{const a=Object.hasOwn(areas,area)?areas[area]:null,m=typeof cell==='string'&&/^(AB|AL|AV)(\d{2,3})$/.exec(cell);return !!(a&&m&&m[1]===a[0]&&+m[2]>=a[1]&&+m[2]<=a[2]);};
const fields=['owner','revision','cell','area','raw','quantity','catalogId','kind','proposedQuantity','note'];
export function validateDecisions(owner,ds){
 check(ownerOk(owner)&&Array.isArray(ds)&&ds.length>0&&ds.length<=MAX_BATCH,'INVALID_DECISIONS');const seen=new Set();let revision;
 for(const d of ds){check(exact(d,fields)&&d.owner===owner&&hex(d.revision)&&cellOk(d.area,d.cell)&&str(d.raw,50000)&&qty(d.quantity)&&qty(d.proposedQuantity)&&str(d.note,2000)&&['catalog','legacy','pending'].includes(d.kind)&&(d.kind==='catalog'?byArtifactId.has(d.catalogId):d.catalogId===null)&&(d.proposedQuantity===null||d.proposedQuantity===d.quantity||d.note.trim().length>0)&&!seen.has(d.cell),'INVALID_DECISION');check(!revision||revision===d.revision,'MIXED_SOURCE_REVISIONS');revision=d.revision;seen.add(d.cell);}
 return structuredClone(ds).sort((a,b)=>a.cell.localeCompare(b.cell));
}
const empty=owner=>({schema:1,owner,batches:[]});
function inspect(owner,doc){
 check(exact(doc,['schema','owner','batches'])&&doc.schema===1&&doc.owner===owner&&Array.isArray(doc.batches)&&doc.batches.length<=MAX_RECORDS&&Buffer.byteLength(JSON.stringify(doc))<=MAX_BYTES,'CORRUPT_REVIEW_JOURNAL');
 const latest=new Map();let previousHash='0'.repeat(64),count=0;const receipts=new Set();
 for(const [i,b] of doc.batches.entries()){
  check(exact(b,['version','actor','at','requestHash','previousHash','decisions','hash'])&&b.version===i+1&&actorOk(b.actor)&&typeof b.at==='string'&&Number.isFinite(Date.parse(b.at))&&hex(b.requestHash)&&b.previousHash===previousHash&&!receipts.has(b.requestHash),'CORRUPT_REVIEW_JOURNAL');
  const ds=validateDecisions(owner,b.decisions);const {hash:actual,...body}=b;check(equal(ds,b.decisions)&&b.requestHash===hash({owner,actor:b.actor,expectedVersion:i,decisions:ds})&&actual===hash(body),'CORRUPT_REVIEW_JOURNAL');
  count+=ds.length;check(count<=MAX_RECORDS,'CORRUPT_REVIEW_JOURNAL');for(const d of ds)latest.set(d.cell,d);receipts.add(b.requestHash);previousHash=actual;
 }
 return {latest,previousHash,count,receipts};
}
function view(doc,info,replayed=false){return {ok:true,owner:doc.owner,version:doc.batches.length,decisions:[...info.latest.values()].sort((a,b)=>a.cell.localeCompare(b.cell)),history:doc.batches.slice(-20).reverse().map(b=>({version:b.version,actor:b.actor,at:b.at,count:b.decisions.length,cells:b.decisions.map(d=>d.cell)})),historyCount:doc.batches.length,recordCount:info.count,replayed,migrationAuthorized:false,playerSheetWrites:0,bankWrites:0};}
// Preview is informational, never an import payload or write authorization.
export function previewMigration(owner,report,saved){
 check(ownerOk(owner)&&report?.ok===true&&report.readOnly===true&&report.migrationAuthorized===false&&report.playerSheetWrites===0&&report.bankWrites===0&&report.summary?.owner===owner&&hex(report.summary.sourceRevision)&&Array.isArray(report.rows)&&Array.isArray(saved.decisions),'INVALID_SOURCE_VIEW');
 const map=new Map(saved.decisions.map(d=>[d.cell,d]));
 const identityReasons=new Set(['ALIAS_REVIEW','CATALOG_REVIEW','STAR_IDENTITY_REVIEW']);
 const blockedWriter=new Set(['ART-0087','ART-0153','ART-0161','ART-0169']);
 const rows=report.rows.map(r=>{
  const old=map.get(r.cell),current=old&&old.revision===report.summary.sourceRevision&&old.area===r.area&&old.raw===r.raw&&old.quantity===r.quantity;
  const d=current?old:null,chosen=d?.kind==='catalog'?d.catalogId:!d&&r.identity==='EXACT'?r.catalogId:null;
  const blockers=new Set(r.reasons);
  if(d?.kind==='catalog')for(const reason of identityReasons)blockers.delete(reason);
  if(old&&!current)blockers.add('STALE_SAVED_DECISION');
  if(d?.kind==='pending')blockers.add('DECISION_PENDING');
  if(d?.kind==='legacy')blockers.add('LEGACY_RETAIN_UNCHANGED');
  if(!chosen||!byArtifactId.has(chosen))blockers.add('IDENTITY_NOT_RESOLVED');
  if(chosen&&blockedWriter.has(chosen))blockers.add('WRITER_IDENTITY_BLOCKED');
  if(r.area!=='storage.amulets')blockers.add('EQUIPMENT_OWNERSHIP_REVIEW');
  if(!qty(r.quantity)||r.quantity===null)blockers.add('QUANTITY_REVIEW');
  if(d?.proposedQuantity!==null&&d?.proposedQuantity!==undefined&&d.proposedQuantity!==r.quantity)blockers.add('QUANTITY_CHANGE_REVIEW');
  return {source:structuredClone(r),savedDecision:d?structuredClone(d):null,decisionState:old?(current?'current':'stale'):'none',proposedCatalogId:chosen,proposedName:byArtifactId.get(chosen)?.name??null,sourceQuantity:r.quantity,proposedQuantity:d?.proposedQuantity??r.quantity,remainingBlockers:[...blockers]};
 });
 const counts=new Map();for(const r of rows)if(r.proposedCatalogId)counts.set(r.proposedCatalogId,(counts.get(r.proposedCatalogId)||0)+1);
 for(const r of rows){if(r.proposedCatalogId&&counts.get(r.proposedCatalogId)>1&&!r.remainingBlockers.includes('DUPLICATE_OR_OVERLAP_REVIEW'))r.remainingBlockers.push('DUPLICATE_OR_OVERLAP_REVIEW');r.remainingBlockers.sort();}
 return {ok:true,schema:'SIRA_C6_MIGRATION_REVIEW_V1',owner,sourceRevision:report.summary.sourceRevision,decisionVersion:saved.version,sourceBlockers:structuredClone(report.summary.blockers??[]),rows,counts:{entries:rows.length,candidateRows:rows.filter(r=>!r.remainingBlockers.length).length,reviewRows:rows.filter(r=>r.remainingBlockers.length).length,staleOrMissingSaved:saved.decisions.filter(d=>!rows.some(r=>r.savedDecision?.cell===d.cell)).length},readOnly:true,migrationAuthorized:false,writeReadiness:'NOT_VERIFIED',playerSheetWrites:0,bankWrites:0};
}
export function createReviewRepository(store,{readInventory,now=()=>new Date().toISOString()}={}){
 check(store&&typeof store.getWithMetadata==='function'&&typeof store.setJSON==='function'&&typeof readInventory==='function','INVALID_ADAPTER');
 const key=owner=>{check(ownerOk(owner),'INVALID_OWNER');return 'review/'+owner;};
 async function load(owner){const c=await store.getWithMetadata(key(owner),{type:'json',consistency:'strong'});if(c===null){const doc=empty(owner);return {doc,etag:null,info:inspect(owner,doc)};}check(c&&typeof c.etag==='string'&&c.etag,'INVALID_STORE_RESPONSE');const doc=structuredClone(c.data);return {doc,etag:c.etag,info:inspect(owner,doc)};}
 return Object.freeze({async read(owner){const c=await load(owner);return view(c.doc,c.info);},async preview(owner){const c=await load(owner);const report=await readInventory(owner);const after=await load(owner);check(c.etag===after.etag,'STALE_REVIEW_VERSION');return previewMigration(owner,report,view(after.doc,after.info));},async save(owner,actor,expectedVersion,decisions){
  check(actorOk(actor)&&integer(expectedVersion),'INVALID_REQUEST');const ds=validateDecisions(owner,decisions),requestHash=hash({owner,actor,expectedVersion,decisions:ds});const c=await load(owner);
  if(c.info.receipts.has(requestHash))return view(c.doc,c.info,true);
  check(c.doc.batches.length===expectedVersion,'STALE_REVIEW_VERSION');
  // Fresh source read: no arbitrary sheet ID, no write route, no client-provided authority.
  const report=await readInventory(owner);check(report?.ok===true&&report.readOnly===true&&report.migrationAuthorized===false&&report.playerSheetWrites===0&&report.bankWrites===0&&report.summary?.owner===owner&&report.summary.sourceRevision===ds[0].revision&&Array.isArray(report.rows),'SOURCE_CHANGED');
  const rows=new Map(report.rows.map(r=>[r.cell,r]));for(const d of ds){const r=rows.get(d.cell);check(r&&r.area===d.area&&r.raw===d.raw&&r.quantity===d.quantity,'SOURCE_ROW_CHANGED');}
  // Never create a new batch for unchanged decisions.
  if(ds.every(d=>equal(d,c.info.latest.get(d.cell))))return view(c.doc,c.info,true);
  check(c.info.count+ds.length<=MAX_RECORDS,'REVIEW_JOURNAL_FULL');const body={version:expectedVersion+1,actor,at:now(),requestHash,previousHash:c.info.previousHash,decisions:ds};const doc={...c.doc,batches:[...c.doc.batches,{...body,hash:hash(body)}]};check(Buffer.byteLength(JSON.stringify(doc))<=MAX_BYTES,'REVIEW_JOURNAL_FULL');inspect(owner,doc);
  // CAS and strong readback. A lost response is accepted only if the exact batch exists.
  try{await store.setJSON(key(owner),doc,c.etag===null?{onlyIfNew:true}:{onlyIfMatch:c.etag});}catch{/* read back even when the response was lost */}
  const confirmed=await load(owner);
  if(confirmed.info.receipts.has(requestHash))return view(confirmed.doc,confirmed.info);
  // A conditional-write refusal is not proof another administrator changed decisions.
  // Distinguish an actually advanced version and an unconfirmed write; never force-write.
  if(confirmed.doc.batches.length!==expectedVersion)fail('STALE_REVIEW_VERSION');
  fail('REVIEW_SAVE_UNCONFIRMED');
 }});
}
