// C.3: isolated-only CAS queue + exact observed GAS confirmation. No HTTP handler,
// real owner, production store, event, equipment, or bank integration.
import {isDeepStrictEqual as equal} from 'node:util';
import {byArtifactId} from './_artifact-catalog-v492.mjs';
import {digest,EQUIPMENT_SLOTS} from './_artifact-ownership-v495b.mjs';
import {createStackState,validateStackState,planStackOperation,planStackConfirmation} from './_artifact-stack-model-v495c20.mjs';
const fail=code=>{throw Object.assign(Error(code),{code});};
const assert=(ok,code)=>{if(!ok)fail(code);};
const clone=x=>JSON.parse(JSON.stringify(x));
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&equal(Object.keys(o).sort(),[...k].sort());
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ownerOk=x=>typeof x==='string'&&/^smoke-c3-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const cellOk=x=>typeof x==='string'&&/^AL(?:5[3-9]|[6-9][0-9]|[12][0-9]{2}|3[01][0-9]|32[0-8])$/.test(x);
const ambiguous=new Set(['ART-0087','ART-0153','ART-0161','ART-0169']);
const order=(a,b)=>a.catalogId.localeCompare(b.catalogId);
const capacity=Object.fromEntries(EQUIPMENT_SLOTS.map((k,i)=>[k,[3,5,4,5,3,4][i]]));
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const stableHash=x=>digest(canonical(x));
const quantities=xs=>xs.map(x=>({catalogId:x.catalogId,quantity:x.quantity})).sort(order);
function opCheck(op){
  assert(keys(op,['id','type','catalogId','quantity'])&&typeof op.id==='string'&&/^C3-[A-Za-z0-9_-]{1,90}$/.test(op.id)&&['grant','spend'].includes(op.type)&&byArtifactId.has(op.catalogId)&&Number.isSafeInteger(op.quantity)&&op.quantity>0,'INVALID_OPERATION');
  assert(op.catalogId!=='ART-0087','STAR_IDENTITY_REVIEW');
  assert(!ambiguous.has(op.catalogId),'CATALOG_IDENTITY_REVIEW');
  return {id:op.id,type:op.type,catalogId:op.catalogId,quantity:op.quantity};
}
function viewCheck(owner,v){
  assert(ownerOk(owner),'ISOLATED_ONLY');
  assert(keys(v,['ownerId','revision','capacity','stacks','freeStorage'])&&v.ownerId===owner&&hex(v.revision)&&equal(v.capacity,capacity)&&Array.isArray(v.stacks)&&Number.isInteger(v.freeStorage)&&v.freeStorage+v.stacks.length===276,'INVALID_MIRROR');
  const ids=new Set(),cells=new Set();
  for(const x of v.stacks){assert(keys(x,['catalogId','quantity','cell'])&&byArtifactId.has(x.catalogId)&&!ambiguous.has(x.catalogId)&&Number.isSafeInteger(x.quantity)&&x.quantity>0&&cellOk(x.cell)&&!ids.has(x.catalogId)&&!cells.has(x.cell),'INVALID_MIRROR');ids.add(x.catalogId);cells.add(x.cell);}
  assert(equal(v.stacks,[...v.stacks].sort(order)),'INVALID_MIRROR');return clone(v);
}
function checked(owner,d){
  assert(keys(d,['schemaVersion','state','source','initialRevision','receiptHash'])&&d.schemaVersion===1&&hex(d.initialRevision)&&hex(d.receiptHash),'INVALID_DOCUMENT');
  const s=validateStackState(owner,d.state),v=viewCheck(owner,d.source);
  assert(s.history.every(j=>['grant','spend'].includes(opCheck(j.op).type))&&s.initial.every(x=>!ambiguous.has(x.catalogId))&&equal(s.capacity,capacity)&&equal(quantities(s.confirmed),quantities(v.stacks)),'MIRROR_CONFLICT');
  if(s.ackCount===0)assert(d.source.revision===d.initialRevision&&d.receiptHash===d.initialRevision,'MIRROR_CONFLICT');
  return d;
}
function expectedHead(owner,s){
  const h=s.history[s.ackCount];assert(h,'EMPTY_QUEUE');
  const base={...s,history:s.history.slice(0,s.ackCount),desired:clone(s.confirmed),revision:2*s.ackCount};
  return planStackOperation(owner,base,base.revision,h.op).state.desired;
}
export function verifyStorageConfirmation(owner,d,response){
  checked(owner,d);const s=d.state,head=s.history[s.ackCount];assert(head,'EMPTY_QUEUE');
  const expected=expectedHead(owner,s),op=head.op;
  assert(keys(response,['ok','replayed','receipt','view'])&&response.ok===true&&typeof response.replayed==='boolean','INVALID_CONFIRMATION');
  const v=viewCheck(owner,response.view),r=response.receipt;
  assert(keys(r,['sequence','op','beforeRevision','afterRevision','cell','beforeQuantity','afterQuantity','previousHash','hash']),'INVALID_RECEIPT');
  const {hash,...body}=r;
  const b=d.source.stacks.find(x=>x.catalogId===op.catalogId),a=v.stacks.find(x=>x.catalogId===op.catalogId);
  assert(r.sequence===s.ackCount+1&&equal(r.op,op)&&r.beforeRevision===d.source.revision&&r.afterRevision===v.revision&&r.beforeRevision!==r.afterRevision&&r.previousHash===d.receiptHash&&hex(hash)&&hash===stableHash(body)&&cellOk(r.cell)&&r.beforeQuantity===(b?.quantity||0)&&r.afterQuantity===(a?.quantity||0)&&(!b||b.cell===r.cell)&&(!a||a.cell===r.cell),'RECEIPT_CONFLICT');
  assert(equal(quantities(expected),quantities(v.stacks)),'MIRROR_CONFLICT');
  assert(equal(d.source.stacks.filter(x=>x.catalogId!==op.catalogId),v.stacks.filter(x=>x.catalogId!==op.catalogId)),'UNRELATED_STACK_CHANGED');
  assert(!d.source.stacks.some(x=>x.catalogId!==op.catalogId&&x.cell===r.cell),'RECEIPT_CONFLICT');
  return checked(owner,{...d,source:v,receiptHash:hash,state:planStackConfirmation(owner,s,op.id,{ownerId:owner,stacks:expected})});
}
export function createIsolatedStorageBridge(store,{approvedOwners,transport}={}){
  assert(store&&typeof store.getWithMetadata==='function'&&typeof store.setJSON==='function'&&typeof transport==='function','INVALID_ADAPTER');
  assert(Array.isArray(approvedOwners)&&approvedOwners.length>0&&approvedOwners.every(ownerOk)&&new Set(approvedOwners).size===approvedOwners.length,'ISOLATED_ONLY');
  const allowed=new Set(approvedOwners),key=o=>{assert(allowed.has(o),'OWNER_NOT_APPROVED');return 'isolated-storage-v495c3/'+o;};
  async function load(owner){const c=await store.getWithMetadata(key(owner),{type:'json',consistency:'strong'});if(c===null)return null;assert(c&&typeof c.etag==='string'&&c.etag,'INVALID_STORE_RESPONSE');return {etag:c.etag,data:checked(owner,clone(c.data))};}
  async function need(owner){const c=await load(owner);assert(c,'NOT_INITIALIZED');return c;}
  async function save(owner,c,d){checked(owner,d);const r=await store.setJSON(key(owner),clone(d),c?{onlyIfMatch:c.etag}:{onlyIfNew:true});if(r?.modified===false)fail('STALE_STATE');assert(r?.modified===true&&typeof r.etag==='string'&&r.etag,'WRITE_UNCONFIRMED');return clone(d);}
  return Object.freeze({
    async read(owner){return (await load(owner))?.data??null;},
    async initialize(owner,view){key(owner);const v=viewCheck(owner,view);const s=createStackState(owner,v.stacks.map(x=>({sourceId:'legacy:'+digest([owner,v.revision,x.cell,x.catalogId]),catalogId:x.catalogId,quantity:x.quantity})),capacity);const d={schemaVersion:1,state:s,source:v,initialRevision:v.revision,receiptHash:v.revision};const c=await load(owner);if(c){assert(c.data.initialRevision===v.revision&&equal(c.data.state.initial,s.initial),'IMPORT_CONFLICT');return c.data;}return save(owner,null,d);},
    async change(owner,revision,input){const c=await need(owner),op=opCheck(input),p=planStackOperation(owner,c.data.state,revision,op);return {data:p.replayed?c.data:await save(owner,c,{...c.data,state:p.state}),replayed:p.replayed};},
    async syncHead(owner){const c=await need(owner),d=c.data,h=d.state.history[d.state.ackCount];if(!h)return {data:d,idle:true};const out=await transport({ownerId:owner,expectedRevision:d.source.revision,op:clone(h.op)});return {data:await save(owner,c,verifyStorageConfirmation(owner,d,out)),idle:false};}
  });
}
