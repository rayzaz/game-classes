// C.2.0: isolated server model, NOT connected to HTTP, GAS, Netlify Blobs or events.
// Trusted, explicitly approved imports only. No conversion of live Lotta or V495B documents.
import {byArtifactId} from './_artifact-catalog-v492.mjs';
import {EQUIPMENT_SLOTS,ownerIdValid,sourceIdValid,digest,importedInstanceId} from './_artifact-ownership-v495b.mjs';
const fail=c=>{throw Object.assign(new Error(c),{code:c});};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const int=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>int(n)&&n>0;
const sort=(a,b)=>a<b?-1:a>b?1:0;
const clone=x=>JSON.parse(JSON.stringify(x));
const keys=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&eq(Object.keys(o).sort(sort),[...ks].sort(sort));
const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/.test(s);
const limit=cid=>byArtifactId.get(cid)?.details?.['Макс. экземпляров у персонажа'];
const MAX_HISTORY=256,MAX_PENDING=32;
const fingerprint=x=>digest(x);
function available(s){return s.quantity-s.equipment.length-s.reservations.reduce((n,x)=>n+x.quantity,0);}
function validOwner(owner){if(!ownerIdValid(owner))fail('INVALID_OWNER');}
function assertSnapshot(owner,capacity,snap){
  if(!keys(capacity,EQUIPMENT_SLOTS)||EQUIPMENT_SLOTS.some(k=>!int(capacity[k])||capacity[k]>1024)||!Array.isArray(snap)||snap.length>270)fail('INVALID_STATE');
  const ids=new Set(),sources=new Set(),refs=new Set(),used=new Map();
  for(const s of snap){
    if(!keys(s,['stackId','sourceId','catalogId','quantity','equipment','reservations'])||!sourceIdValid(s.sourceId)||s.stackId!==importedInstanceId(owner,s.sourceId)||sources.has(s.sourceId)||ids.has(s.catalogId)||!byArtifactId.has(s.catalogId)||!positive(s.quantity)||!Array.isArray(s.equipment)||!Array.isArray(s.reservations))fail('INVALID_STACK');
    sources.add(s.sourceId);ids.add(s.catalogId);
    const slot=byArtifactId.get(s.catalogId).slotKey;
    for(const e of s.equipment){if(!keys(e,['instanceId','slotKey'])||!id(e.instanceId)||refs.has(e.instanceId)||!slot||slot!==e.slotKey)fail('INVALID_EQUIPMENT');refs.add(e.instanceId);used.set(slot,(used.get(slot)||0)+1);if(used.get(slot)>capacity[slot])fail('SLOT_LIMIT');}
    let total=0;const evs=new Set();for(const r of s.reservations){if(!keys(r,['eventId','quantity'])||!id(r.eventId)||evs.has(r.eventId)||!positive(r.quantity))fail('INVALID_RESERVATION');evs.add(r.eventId);total+=r.quantity;if(!int(total))fail('INVALID_RESERVATION');}
    if(!int(available(s)))fail('INSUFFICIENT_AVAILABLE');
  }
  return snap;
}
function normalizedOp(op){
  if(!op||!id(op.id)||!byArtifactId.has(op.catalogId))fail('INVALID_OPERATION');
  const base={id:op.id,type:op.type,catalogId:op.catalogId};
  const k=['id','type','catalogId'];
  if(['grant','spend','reserve','release'].includes(op.type)){k.push('quantity');if(!positive(op.quantity))fail('INVALID_QUANTITY');base.quantity=op.quantity;}
  if(['reserve','release'].includes(op.type)){k.push('eventId');if(!id(op.eventId))fail('INVALID_EVENT');base.eventId=op.eventId;}
  if(op.type==='unequip'){k.push('instanceId');if(!id(op.instanceId))fail('INVALID_INSTANCE');base.instanceId=op.instanceId;}
  if(!['grant','spend','reserve','release','equip','unequip'].includes(op.type)||!keys(op,k))fail('INVALID_OPERATION');return base;
}
function transition(owner,capacity,previous,op){
  const arr=clone(previous);let s=arr.find(x=>x.catalogId===op.catalogId);
  if(!s&&op.type!=='grant')fail('NOT_OWNED');
  if(op.type==='grant'){
    const n=(s?.quantity||0)+op.quantity,m=limit(op.catalogId);
    if(!positive(n))fail('QUANTITY_OVERFLOW');if(Number.isInteger(m)&&n>m)fail('CATALOG_LIMIT');
    if(!s){const sourceId='grant:'+op.id;if(!sourceIdValid(sourceId))fail('INVALID_SOURCE');s={stackId:importedInstanceId(owner,sourceId),sourceId,catalogId:op.catalogId,quantity:n,equipment:[],reservations:[]};arr.push(s);}else s.quantity=n;
  }else if(op.type==='spend'){
    if(op.quantity>available(s))fail('INSUFFICIENT_AVAILABLE');s.quantity-=op.quantity;if(!s.quantity)arr.splice(arr.indexOf(s),1);
  }else if(op.type==='equip'){
    const slotKey=byArtifactId.get(s.catalogId).slotKey;if(!slotKey)fail('NOT_EQUIPPABLE');if(available(s)<1)fail('INSUFFICIENT_AVAILABLE');s.equipment.push({instanceId:'EQ-'+digest([owner,s.stackId,op.id]),slotKey});
  }else if(op.type==='unequip'){
    const i=s.equipment.findIndex(x=>x.instanceId===op.instanceId);if(i<0)fail('NOT_OWNED');s.equipment.splice(i,1);
  }else if(op.type==='reserve'){
    if(op.quantity>available(s))fail('INSUFFICIENT_AVAILABLE');const r=s.reservations.find(x=>x.eventId===op.eventId);if(r)r.quantity+=op.quantity;else s.reservations.push({eventId:op.eventId,quantity:op.quantity});
  }else if(op.type==='release'){
    const r=s.reservations.find(x=>x.eventId===op.eventId);if(!r||r.quantity<op.quantity)fail('RESERVATION_MISMATCH');r.quantity-=op.quantity;if(!r.quantity)s.reservations.splice(s.reservations.indexOf(r),1);
  }
  arr.sort((a,b)=>sort(a.catalogId,b.catalogId));return assertSnapshot(owner,capacity,arr);
}
// All historic excess stock is preserved on import. Only new grants enforce current numeric cap.
// Different individual properties, unknown aliases, duplicate rows and equipment imports require a later audited adapter.
export function createStackState(owner,approved,capacity){
  validOwner(owner);if(!Array.isArray(approved))fail('IMPORT_REVIEW');
  const initial=approved.map(e=>{if(!keys(e,['sourceId','catalogId','quantity'])||!sourceIdValid(e.sourceId)||e.sourceId.startsWith('grant:'))fail('IMPORT_REVIEW');return {stackId:importedInstanceId(owner,e.sourceId),sourceId:e.sourceId,catalogId:e.catalogId,quantity:e.quantity,equipment:[],reservations:[]};}).sort((a,b)=>sort(a.catalogId,b.catalogId));
  assertSnapshot(owner,capacity,initial);return {schemaVersion:1,ownerId:owner,capacity:clone(capacity),initial,desired:clone(initial),confirmed:clone(initial),history:[],ackCount:0,revision:0};
}
export function validateStackState(owner,state){
  validOwner(owner);if(!keys(state,['schemaVersion','ownerId','capacity','initial','desired','confirmed','history','ackCount','revision'])||state.schemaVersion!==1||state.ownerId!==owner||!Array.isArray(state.history)||state.history.length>MAX_HISTORY||!int(state.ackCount)||state.ackCount>state.history.length||state.history.length-state.ackCount>MAX_PENDING||state.revision!==state.history.length+state.ackCount)fail('INVALID_STATE');
  let snap=assertSnapshot(owner,state.capacity,state.initial);if(snap.some(s=>s.equipment.length||s.reservations.length||s.sourceId.startsWith('grant:')))fail('INVALID_IMPORT');
  let confirmed=snap;const seen=new Set();
  for(let i=0;i<state.history.length;i++){
    const j=state.history[i];if(!keys(j,['op','before','after'])||!eq(j.op,normalizedOp(j.op))||seen.has(j.op.id)||j.before!==fingerprint(snap))fail('INVALID_HISTORY');seen.add(j.op.id);snap=transition(owner,state.capacity,snap,j.op);if(j.after!==fingerprint(snap))fail('INVALID_HISTORY');if(i+1===state.ackCount)confirmed=snap;
  }
  if(!eq(snap,state.desired)||!eq(confirmed,state.confirmed))fail('INVALID_STATE');return state;
}
export function planStackOperation(owner,state,revision,input){
  validateStackState(owner,state);const op=normalizedOp(input),old=state.history.find(x=>x.op.id===op.id);
  if(old){if(!eq(old.op,op))fail('OPERATION_ID_REUSED');return {state,replayed:true,receipt:clone(old)};}
  if(revision!==state.revision)fail('STALE_STATE');if(state.history.length>=MAX_HISTORY)fail('HISTORY_FULL');if(state.history.length-state.ackCount>=MAX_PENDING)fail('QUEUE_FULL');
  const desired=transition(owner,state.capacity,state.desired,op),receipt={op,before:fingerprint(state.desired),after:fingerprint(desired)};
  const next={...state,desired,history:[...state.history,receipt],revision:state.revision+1};return {state:validateStackState(owner,next),replayed:false,receipt:clone(receipt)};
}
export function planStackConfirmation(owner,state,operationId,mirror){
  validateStackState(owner,state);const head=state.history[state.ackCount];if(!head||head.op.id!==operationId)fail('NOT_QUEUE_HEAD');
  if(!keys(mirror,['ownerId','stacks'])||mirror.ownerId!==owner)fail('MIRROR_CONFLICT');
  const expected=transition(owner,state.capacity,state.confirmed,head.op);if(!eq(expected,mirror.stacks)||fingerprint(expected)!==head.after)fail('MIRROR_CONFLICT');
  return validateStackState(owner,{...state,confirmed:expected,ackCount:state.ackCount+1,revision:state.revision+1});
}
export function stackView(owner,state){validateStackState(owner,state);return state.desired.map(s=>({catalogId:s.catalogId,stackId:s.stackId,owned:s.quantity,equipped:s.equipment.length,reserved:s.reservations.reduce((n,r)=>n+r.quantity,0),available:available(s),overCatalogLimit:Number.isInteger(limit(s.catalogId))&&s.quantity>limit(s.catalogId)}));}
// Test-only adapter: no actual Netlify key or external store is opened. Atomic desired+history in one CAS.
export function createMemoryStackRepository(){
  const docs=new Map();
  return Object.freeze({
    initialize(owner,approved,capacity){if(docs.has(owner))fail('ALREADY_INITIALIZED');const state=createStackState(owner,approved,capacity);docs.set(owner,clone(state));return clone(state);},
    read(owner){return docs.has(owner)?clone(docs.get(owner)):null;},
    compareAndSet(owner,expectedRevision,next){const old=docs.get(owner);if(!old||old.revision!==expectedRevision)fail('STALE_STATE');validateStackState(owner,next);if(next.revision!==old.revision+1||!eq(next.initial,old.initial)||!eq(next.capacity,old.capacity)||!eq(next.history.slice(0,old.history.length),old.history)||!((next.history.length===old.history.length+1&&next.ackCount===old.ackCount)||(next.history.length===old.history.length&&next.ackCount===old.ackCount+1)))fail('INVALID_TRANSITION');docs.set(owner,clone(next));return clone(next);}
  });
}
