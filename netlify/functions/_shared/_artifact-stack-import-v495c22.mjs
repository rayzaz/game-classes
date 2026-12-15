// C.2.2: pure, read-only import assessment. Never initializes a repository.
// A GAS projection is an observation, not an authorization or proof of ownership.
import {byArtifactId} from './_artifact-catalog-v492.mjs';
import {EQUIPMENT_SLOTS,ownerIdValid,digest} from './_artifact-ownership-v495b.mjs';
import {createStackState,stackView} from './_artifact-stack-model-v495c20.mjs';
const fail=code=>{throw Object.assign(new Error(code),{code});};
const clone=x=>JSON.parse(JSON.stringify(x));
const norm=s=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase().replace(/ё/g,'е');
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const int=n=>Number.isSafeInteger(n)&&n>=0;
const sameKeys=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const strings=x=>Array.isArray(x)&&x.every(s=>typeof s==='string'&&s.length>0)&&new Set(x).size===x.length;
const sizes=[3,5,4,5,3,4];
const sort=(a,b)=>a<b?-1:a>b?1:0;
const idx=new Map();
for(const a of byArtifactId.values())for(const n of [a.name,a.originalName,...(a.id==='ART-0223'?['Звёздные кристаллы','Звёздные камни']:[])]){
  if(typeof n!=='string'||!n.trim())continue;const k=norm(n),s=idx.get(k)||new Set();s.add(a.id);idx.set(k,s);
}
function parse(raw){
  if(!raw.trim()||/[\r\n]/.test(raw))return null;
  let stem=raw.trim(),quantity=1;
  if(!idx.has(norm(stem)))for(const re of [/^(.+?)\s*\(\s*(\d+)\s*\)\s*[:.]?$/u,/^(.+?)\s+(\d+)\s*шт\.?\s*[:.]?$/iu,/^(.+?)(?:\s*×\s*|\s+[xх]\s*)(\d+)\s*$/iu,/^(.+?)\s+(\d+)\s*[:.]?$/u]){
    const m=stem.match(re);if(m){stem=m[1].trim();quantity=Number(m[2]);break;}
  }
  return {quantity,ids:[...(idx.get(norm(stem))||[])].sort()};
}
const entryKeys=['cell','area','raw','quantity','catalogId','candidateIds','kind','instanceId','sourceCell','slotKey','flags'];
const viewKeys=['schemaVersion','ownerId','revision','capacity','freeStorage','entries','issues','readOnly','writeReadiness','authoritativeOwnership'];
const isCell=s=>typeof s==='string'&&/^[A-Z]{1,2}[1-9]\d{0,2}$/.test(s);
const isStorageCell=s=>/^AL\d+$/.test(s)&&Number(s.slice(2))>=53&&Number(s.slice(2))<=328;
const nullableStr=s=>s===null||typeof s==='string';
export function assessStackImport(owner,view){
  if(!ownerIdValid(owner))fail('INVALID_OWNER');
  if(!sameKeys(view,viewKeys)||view.schemaVersion!==1||view.ownerId!==owner||!hex(view.revision)||view.readOnly!==true||view.authoritativeOwnership!==false||view.writeReadiness!=='NOT_VERIFIED'||!sameKeys(view.capacity,EQUIPMENT_SLOTS)||!int(view.freeStorage)||view.freeStorage>276||!Array.isArray(view.entries)||view.entries.length>3030||!strings(view.issues))fail('INVALID_PROJECTION');
  const capacity=Object.fromEntries(EQUIPMENT_SLOTS.map((k,i)=>{const v=view.capacity[k];if(!int(v)||v>sizes[i])fail('INVALID_CAPACITY');return [k,v];}));
  const blockers=new Set(view.issues),seen=new Set(),counts=new Map(),rows=[];
  if(owner==='lotta-farren')blockers.add('LEGACY_OWNER');
  for(const e of view.entries){
    if(!sameKeys(e,entryKeys)||!isCell(e.cell)||seen.has(e.cell)||!['storage.amulets',...EQUIPMENT_SLOTS].includes(e.area)||typeof e.raw!=='string'||!(e.quantity===null||int(e.quantity)&&e.quantity>0)||!nullableStr(e.catalogId)||!strings(e.candidateIds)||!strings(e.flags)||!['legacyStack','legacyEquipment','review','pilotOwned','pilotReference'].includes(e.kind)||![e.instanceId,e.sourceCell,e.slotKey].every(nullableStr))fail('INVALID_ENTRY');
    seen.add(e.cell);
    const reasons=new Set(e.flags),p=parse(e.raw);
    if(e.kind!=='legacyStack'||e.area!=='storage.amulets'||e.instanceId!==null||e.sourceCell!==null||e.slotKey!==null)reasons.add('OWNERSHIP_REVIEW');
    if(e.area==='storage.amulets'&&!isStorageCell(e.cell))reasons.add('CELL_REVIEW');
    if(!e.catalogId||!byArtifactId.has(e.catalogId)||!p||p.ids.length!==1||p.ids[0]!==e.catalogId||p.quantity!==e.quantity||e.candidateIds.length!==1||e.candidateIds[0]!==e.catalogId)reasons.add('CATALOG_OR_QUANTITY_REVIEW');
    if(e.catalogId){const a=counts.get(e.catalogId)||[];a.push(e.cell);counts.set(e.catalogId,a);}
    rows.push({entry:Object.fromEntries(entryKeys.map(k=>[k,k==='flags'||k==='candidateIds'?[...e[k]].sort():e[k]])),reasons:[...reasons].sort()});
  }
  for(const r of rows){if(r.entry.catalogId&&counts.get(r.entry.catalogId).length>1)r.reasons=[...new Set([...r.reasons,'DUPLICATE_OR_OVERLAP_REVIEW'])].sort();for(const x of r.reasons)blockers.add(x);}
  const occupied=new Set(rows.filter(r=>r.entry.area==='storage.amulets').map(r=>r.entry.cell.match(/\d+$/)[0]));
  if(view.freeStorage+occupied.size>276)fail('INVALID_STORAGE_COUNT');
  if(view.freeStorage+occupied.size!==276)blockers.add('UNACCOUNTED_STORAGE_ROWS');
  rows.sort((a,b)=>sort(a.entry.cell,b.entry.cell));
  const canPrepare=blockers.size===0;
  let proposed=null;
  if(canPrepare){
    const entries=rows.map(({entry:e})=>({sourceId:'legacy:'+digest([owner,view.revision,e.cell,e.catalogId]),catalogId:e.catalogId,quantity:e.quantity}));
    const state=createStackState(owner,entries,capacity);
    proposed={entries,capacity:clone(capacity),view:stackView(owner,state)};
  }
  const result={ownerId:owner,sourceRevision:view.revision,capacity,freeStorage:view.freeStorage,rows,blockers:[...blockers].sort(),canPrepare,proposed,readOnly:true,authoritativeOwnership:false,writeReadiness:'NOT_VERIFIED'};
  return {...result,planDigest:digest(result)};
}
// Even a matching plan is not a permission grant. This returns data only, no writes.
export function checkImportPreview(owner,currentView,previousDigest){
  if(!hex(previousDigest))fail('INVALID_PLAN_DIGEST');
  const next=assessStackImport(owner,currentView);
  if(next.planDigest!==previousDigest)fail('STALE_IMPORT_PREVIEW');
  if(!next.canPrepare)fail('IMPORT_REVIEW_REQUIRED');
  return clone(next.proposed);
}
