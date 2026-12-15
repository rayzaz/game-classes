// C4: bounded storage-only queue and complete durable receipt ledger. Isolated owners only.
// Does not open a production store or register an HTTP mutation route.
import {isDeepStrictEqual as equal} from 'node:util';
import {byArtifactId} from './_artifact-catalog-v492.mjs';
import {digest} from './_artifact-ownership-v495b.mjs';
export const MAX_RECEIPTS=4096, MAX_PENDING=32;
const fail=code=>{throw Object.assign(Error(code),{code});};
const check=(v,code)=>{if(!v)fail(code);};
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&equal(Object.keys(v).sort(),[...k].sort());
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=v=>Number.isSafeInteger(v)&&v>=0;
const ownerOk=v=>typeof v==='string'&&/^smoke-c3-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const cellOk=v=>typeof v==='string'&&/^AL(?:5[3-9]|[6-9][0-9]|[12][0-9]{2}|3[01][0-9]|32[0-8])$/.test(v);
const ambiguous=new Set(['ART-0087','ART-0153','ART-0161','ART-0169']);
const cap={'equipment.headNeck':3,'equipment.torso':5,'equipment.shouldersArms':4,'equipment.belt':5,'equipment.back':3,'equipment.legsShoes':4};
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const stableHash=v=>digest(canonical(v));
const clone=structuredClone;
const sorted=m=>[...m.values()].sort((a,b)=>a.catalogId.localeCompare(b.catalogId));
const qtys=xs=>xs.map(({catalogId,quantity})=>({catalogId,quantity}));
function opCheck(o){check(keys(o,['id','type','catalogId','quantity'])&&typeof o.id==='string'&&/^C3-[A-Za-z0-9_-]{1,90}$/.test(o.id)&&['grant','spend'].includes(o.type)&&byArtifactId.has(o.catalogId)&&int(o.quantity)&&o.quantity>0,'INVALID_OPERATION');check(!ambiguous.has(o.catalogId),'CATALOG_IDENTITY_REVIEW');return o;}
function viewCheck(owner,v){check(ownerOk(owner),'ISOLATED_ONLY');check(keys(v,['ownerId','revision','capacity','stacks','freeStorage'])&&v.ownerId===owner&&hex(v.revision)&&equal(v.capacity,cap)&&Array.isArray(v.stacks)&&int(v.freeStorage)&&v.freeStorage+v.stacks.length===276,'INVALID_MIRROR');const ids=new Set(),cells=new Set();for(const s of v.stacks){check(keys(s,['catalogId','quantity','cell'])&&byArtifactId.has(s.catalogId)&&!ambiguous.has(s.catalogId)&&int(s.quantity)&&s.quantity>0&&cellOk(s.cell)&&!ids.has(s.catalogId)&&!cells.has(s.cell),'INVALID_MIRROR');ids.add(s.catalogId);cells.add(s.cell);}check(equal(v.stacks,[...v.stacks].sort((a,b)=>a.catalogId.localeCompare(b.catalogId))),'INVALID_MIRROR');return v;}
function nextQuantity(m,o){opCheck(o);const before=m.get(o.catalogId)?.quantity||0,q=before+(o.type==='grant'?o.quantity:-o.quantity);check(int(q),'INSUFFICIENT_OR_OVERFLOW');const limit=byArtifactId.get(o.catalogId).details['Макс. экземпляров у персонажа'];check(o.type!=='grant'||!Number.isInteger(limit)||q<=limit,'CATALOG_LIMIT');return {before,q};}
function applyPending(m,o){const {q}=nextQuantity(m,o);if(q)m.set(o.catalogId,{catalogId:o.catalogId,quantity:q});else m.delete(o.catalogId);check(m.size<=276,'STORAGE_FULL');}
function applyReceipt(m,r,seq,revision,previousHash){
 check(keys(r,['sequence','op','beforeRevision','afterRevision','cell','beforeQuantity','afterQuantity','previousHash','hash']),'INVALID_RECEIPT');
 const {hash,...body}=r,o=opCheck(r.op),{before,q}=nextQuantity(m,o),old=m.get(o.catalogId);
 check(r.sequence===seq&&r.beforeRevision===revision&&hex(r.afterRevision)&&r.afterRevision!==revision&&r.previousHash===previousHash&&hex(hash)&&hash===stableHash(body)&&cellOk(r.cell)&&r.beforeQuantity===before&&r.afterQuantity===q&&(!old||old.cell===r.cell)&&![...m.values()].some(s=>s.catalogId!==o.catalogId&&s.cell===r.cell),'RECEIPT_CONFLICT');
 if(q)m.set(o.catalogId,{catalogId:o.catalogId,quantity:q,cell:r.cell});else m.delete(o.catalogId);return {revision:r.afterRevision,hash};
}
export function inspectJournal(owner,d){
 check(keys(d,['schemaVersion','initial','source','receipts','pending','revision'])&&d.schemaVersion===1&&Array.isArray(d.receipts)&&Array.isArray(d.pending)&&d.receipts.length+d.pending.length<=MAX_RECEIPTS&&d.pending.length<=MAX_PENDING&&d.revision===2*d.receipts.length+d.pending.length,'INVALID_DOCUMENT');
 const initial=viewCheck(owner,d.initial),source=viewCheck(owner,d.source),m=new Map(initial.stacks.map(s=>[s.catalogId,s])),seen=new Map();let revision=initial.revision,hash=revision;
 for(const [i,r] of d.receipts.entries()){check(!seen.has(r?.op?.id),'DUPLICATE_OPERATION');const tail=applyReceipt(m,r,i+1,revision,hash);revision=tail.revision;hash=tail.hash;seen.set(r.op.id,{op:r.op,status:'confirmed'});}
 check(revision===source.revision&&equal(sorted(m),source.stacks),'MIRROR_CONFLICT');
 for(const o of d.pending){opCheck(o);check(!seen.has(o.id),'DUPLICATE_OPERATION');applyPending(m,o);seen.set(o.id,{op:o,status:'pending'});}
 return {seen,hash,desired:qtys(sorted(m)),confirmed:qtys(source.stacks)};
}
export function createStorageJournal(store,{approvedOwners,transport}={}){
 check(store&&typeof store.getWithMetadata==='function'&&typeof store.setJSON==='function'&&typeof transport==='function','INVALID_ADAPTER');
 check(Array.isArray(approvedOwners)&&approvedOwners.length>0&&approvedOwners.every(ownerOk)&&new Set(approvedOwners).size===approvedOwners.length,'ISOLATED_ONLY');
 const owners=new Set(approvedOwners),key=o=>{check(owners.has(o),'OWNER_NOT_APPROVED');return 'isolated-storage-v495c4/'+o;};
 async function load(o){const c=await store.getWithMetadata(key(o),{type:'json',consistency:'strong'});if(c===null)return null;check(c&&typeof c.etag==='string'&&c.etag,'INVALID_STORE_RESPONSE');const data=clone(c.data);return {etag:c.etag,data,info:inspectJournal(o,data)};}
 async function need(o){const c=await load(o);check(c,'NOT_INITIALIZED');return c;}
 async function save(o,c,d){inspectJournal(o,d);const r=await store.setJSON(key(o),clone(d),c?{onlyIfMatch:c.etag}:{onlyIfNew:true});if(r?.modified===false)fail('STALE_STATE');check(r?.modified===true&&typeof r.etag==='string'&&r.etag,'WRITE_UNCONFIRMED');return clone(d);}
 return Object.freeze({
  async read(o){return (await load(o))?.data??null;},
  async initialize(o,v){key(o);viewCheck(o,v);const c=await load(o);if(c){check(equal(c.data.initial,v),'IMPORT_CONFLICT');return c.data;}return save(o,null,{schemaVersion:1,initial:clone(v),source:clone(v),receipts:[],pending:[],revision:0});},
  async change(o,revision,input){const c=await need(o),d=c.data,op=opCheck(input),old=c.info.seen.get(op.id);if(old){check(equal(old.op,op),'OPERATION_ID_REUSED');return {data:d,replayed:true,status:old.status};}check(revision===d.revision,'STALE_STATE');check(d.receipts.length+d.pending.length<MAX_RECEIPTS,'JOURNAL_FULL');check(d.pending.length<MAX_PENDING,'QUEUE_FULL');return {data:await save(o,c,{...d,pending:[...d.pending,clone(op)],revision:d.revision+1}),replayed:false,status:'pending'};},
  async syncHead(o){const c=await need(o),d=c.data,op=d.pending[0];if(!op)return {data:d,idle:true};const r=await transport({ownerId:o,expectedRevision:d.source.revision,op:clone(op)});check(keys(r,['ok','replayed','receipt','view'])&&r.ok===true&&typeof r.replayed==='boolean'&&equal(r.receipt?.op,op),'INVALID_CONFIRMATION');viewCheck(o,r.view);const m=new Map(d.source.stacks.map(s=>[s.catalogId,s]));const tail=applyReceipt(m,r.receipt,d.receipts.length+1,d.source.revision,c.info.hash);check(tail.revision===r.view.revision&&equal(sorted(m),r.view.stacks),'MIRROR_CONFLICT');return {data:await save(o,c,{...d,source:clone(r.view),receipts:[...d.receipts,clone(r.receipt)],pending:d.pending.slice(1),revision:d.revision+1}),idle:false};}
 });
}
