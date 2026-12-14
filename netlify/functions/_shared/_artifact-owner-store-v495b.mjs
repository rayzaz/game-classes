// V4.9.5B: dormant internal repository for the next migration stage.
// No route, scheduled function, GAS writes, grants, transfer or consumption.
// All inputs must come from trusted server adapters. Before activation V4.9.5C
// must supply authenticated owner resolution, audited sheet mapping, event lock,
// worker lease/retry/conflict handling and verified GAS readback.
import {randomUUID} from 'node:crypto';
import {byArtifactId} from './_artifact-catalog-v492.mjs';
import {EQUIPMENT_SLOTS,ownerIdValid,sourceIdValid,importedInstanceId,assertOwnedGraph,digest} from './_artifact-ownership-v495b.mjs';
const MAX_ITEMS=1024,MAX_QUEUE=32; // technical guards, not game balance rules
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sorted=xs=>[...xs].sort(cmp);
const fail=(code,message)=>Object.assign(Error(message),{code});
const bad=()=>fail('ARTIFACT_STATE_INVALID','Invalid owner document');
const stale=()=>fail('ARTIFACT_STALE','Owner document changed; read again');
const spec=item=>{const a=byArtifactId.get(item.catalogId);return a&&{catalogId:a.id,slotKey:a.slotKey};};
const key=owner=>{if(!ownerIdValid(owner))throw bad();return 'artifact-ownership-v495b/'+owner;};
export {key as artifactOwnerKey};
const immutable=items=>items.map(i=>[i.instanceId,i.ownerId,i.sourceId,i.catalogId]).sort((a,b)=>cmp(a[0],b[0]));
const equipped=items=>sorted(items.filter(i=>i.equipped).map(i=>i.instanceId));
const signature=(items,ids)=>digest([immutable(items),ids]);
function validateCapacity(capacity){
  if(!capacity||Object.keys(capacity).length!==EQUIPMENT_SLOTS.length||EQUIPMENT_SLOTS.some(k=>!Number.isInteger(capacity[k])||capacity[k]<0||capacity[k]>MAX_ITEMS))throw bad();
  return Object.fromEntries(EQUIPMENT_SLOTS.map(k=>[k,capacity[k]]));
}
function validateItems(owner,items,capacity){
  if(!Array.isArray(items)||items.length>MAX_ITEMS)throw bad();
  const counts=new Map(),used=new Map(),sources=new Set();
  for(const i of items){
    if(!i||!sourceIdValid(i.sourceId)||sources.has(i.sourceId)||i.instanceId!==importedInstanceId(owner,i.sourceId)||!spec(i))throw bad();
    sources.add(i.sourceId);
    const a=byArtifactId.get(i.catalogId),n=(counts.get(a.id)||0)+1;counts.set(a.id,n);
    const max=a.details?.['Макс. экземпляров у персонажа'];
    // Only the explicit numeric catalog limit. Lifetime history and grants are disabled.
    if(Number.isInteger(max)&&n>max)throw fail('ARTIFACT_CATALOG_LIMIT','Catalog ownership limit exceeded');
    if(i.equipped){const s=a.slotKey;used.set(s,(used.get(s)||0)+1);if(!s||used.get(s)>capacity[s])throw fail('ARTIFACT_SLOT_LIMIT','No audited capacity in equipment slot');}
  }
  assertOwnedGraph(owner,items,items.filter(i=>i.equipped).map(i=>({ownerId:owner,instanceId:i.instanceId,slotKey:spec(i).slotKey})),spec);
}
function withEquipped(items,ids){
  if(!Array.isArray(ids)||ids.some(i=>typeof i!=='string')||JSON.stringify(ids)!==JSON.stringify(sorted(new Set(ids))))throw bad();
  const owned=new Set(items.map(i=>i.instanceId));if(ids.some(i=>!owned.has(i)))throw bad();
  const set=new Set(ids);return items.map(i=>({...i,equipped:set.has(i.instanceId)}));
}
function nextItems(items,operation,instanceId){
  if(!['equip','unequip'].includes(operation))throw bad();
  const i=items.find(i=>i.instanceId===instanceId);
  if(!i||!spec(i)?.slotKey)throw fail('ARTIFACT_NOT_OWNED_OR_NOT_EQUIPPABLE','Artifact is not owned or cannot be equipped');
  return i.equipped===(operation==='equip')?items:items.map(x=>x.instanceId===instanceId?{...x,equipped:operation==='equip'}:x);
}
export function validateArtifactOwnerState(owner,r){
  if(!ownerIdValid(owner)||r?.schemaVersion!==1||r.ownerId!==owner||!Number.isSafeInteger(r.revision)||r.revision<0||typeof r.importFingerprint!=='string'||!/^[a-f0-9]{64}$/.test(r.importFingerprint)||!Array.isArray(r.queue)||r.queue.length>MAX_QUEUE)throw bad();
  const capacity=validateCapacity(r.capacity);validateItems(owner,r.items,capacity);
  let working=withEquipped(r.items,r.confirmed);validateItems(owner,working,capacity);
  const jobs=new Set();
  for(const j of r.queue){
    if(!j||j.ownerId!==owner||typeof j.id!=='string'||!j.id||jobs.has(j.id)||j.before!==signature(working,equipped(working)))throw bad();
    const next=nextItems(working,j.operation,j.instanceId);if(next===working)throw bad();validateItems(owner,next,capacity);
    if(j.after!==signature(next,equipped(next)))throw bad();jobs.add(j.id);working=next;
  }
  if(signature(working,equipped(working))!==signature(r.items,equipped(r.items)))throw bad();
  return r;
}
// Explicit, complete import only. No guessing names, generating IDs from cell coordinates,
// or automatically importing changes. Stable source IDs must be supplied by an audited adapter.
export function createArtifactOwnerState(owner,entries,capacity){
  if(!ownerIdValid(owner)||!Array.isArray(entries)||entries.length>MAX_ITEMS)throw bad();
  capacity=validateCapacity(capacity);
  const items=entries.map(e=>{
    if(!e||!sourceIdValid(e.sourceId)||typeof e.equipped!=='boolean'||(e.ownerId!==undefined&&e.ownerId!==owner))throw bad();
    const instanceId=importedInstanceId(owner,e.sourceId);
    if(e.instanceId!==undefined&&e.instanceId!==instanceId)throw bad();
    return {instanceId,ownerId:owner,sourceId:e.sourceId,catalogId:e.catalogId,equipped:e.equipped};
  }).sort((a,b)=>cmp(a.instanceId,b.instanceId));
  const confirmed=equipped(items),importFingerprint=digest([owner,capacity,immutable(items),confirmed]);
  return validateArtifactOwnerState(owner,{schemaVersion:1,ownerId:owner,revision:0,capacity,items,confirmed,queue:[],importFingerprint});
}
export function planArtifactEquipment(owner,state,expectedRevision,operation,instanceId){
  const r=validateArtifactOwnerState(owner,state);if(expectedRevision!==r.revision)throw stale();
  const items=nextItems(r.items,operation,instanceId);if(items===r.items)return r;
  if(r.queue.length>=MAX_QUEUE)throw fail('ARTIFACT_QUEUE_FULL','Owner queue is full');
  validateItems(owner,items,r.capacity);
  const job={id:randomUUID(),ownerId:owner,operation,instanceId,before:signature(r.items,equipped(r.items)),after:signature(items,equipped(items))};
  return validateArtifactOwnerState(owner,{...r,revision:r.revision+1,items,queue:[...r.queue,job]});
}
// A trusted worker must independently verify a full mirror snapshot before calling this.
// This function never contacts GAS and must not be exposed as a client action.
export function planArtifactConfirmation(owner,state,jobId,mirror){
  const r=validateArtifactOwnerState(owner,state),job=r.queue[0];
  if(!job||job.id!==jobId)throw stale();
  if(mirror?.ownerId!==owner)throw bad();
  validateItems(owner,mirror.items,r.capacity);
  const ids=equipped(mirror.items);
  if(signature(mirror.items,ids)!==job.after)throw fail('ARTIFACT_MIRROR_CONFLICT','Mirror does not confirm the expected transition');
  return validateArtifactOwnerState(owner,{...r,revision:r.revision+1,confirmed:ids,queue:r.queue.slice(1)});
}
// CAS on the complete owner document: desired state and queue are one atomic write.
// Explicit store injection prevents accidental creation of production blobs during import.
export function createArtifactOwnerRepository(store){
  if(!store||typeof store.getWithMetadata!=='function'||typeof store.setJSON!=='function')throw bad();
  async function load(owner){if(owner==='lotta-farren')throw fail('ARTIFACT_LEGACY_OWNER','Lotta still uses the existing pilot document');const c=await store.getWithMetadata(key(owner),{type:'json',consistency:'strong'});if(c===null)return null;if(!c?.etag)throw bad();return {etag:c.etag,state:validateArtifactOwnerState(owner,c.data)};}
  async function write(owner,state,etag){
    validateArtifactOwnerState(owner,state);
    const out=await store.setJSON(key(owner),state,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
    if(out?.modified===false)throw stale();if(out?.modified!==true||!out.etag)throw fail('ARTIFACT_WRITE_UNCONFIRMED','Storage did not confirm the write');return state;
  }
  return Object.freeze({
    read:async owner=>(await load(owner))?.state??null,
    initialize:async(owner,entries,capacity)=>{const proposed=createArtifactOwnerState(owner,entries,capacity),c=await load(owner);if(c){if(c.state.importFingerprint!==proposed.importFingerprint)throw fail('ARTIFACT_IMPORT_CONFLICT','Owner already has a different import');return c.state;}return write(owner,proposed,null);},
    changeEquipment:async(owner,revision,operation,id)=>{const c=await load(owner);if(!c)throw bad();const next=planArtifactEquipment(owner,c.state,revision,operation,id);return next===c.state?next:write(owner,next,c.etag);},
    confirmHead:async(owner,jobId,mirror)=>{const c=await load(owner);if(!c)throw bad();return write(owner,planArtifactConfirmation(owner,c.state,jobId,mirror),c.etag);},
  });
}
