// Read-only reconciliation of existing Lotta pilot. Never initializes or writes a Blob.
import {isDeepStrictEqual as equal} from 'node:util';
import {json,readSession} from './_shared/_auth.mjs';
import {LOTTA,PILOT_ID,PILOT_NAME,validPilotState} from './_shared/_lotta-equipment-v49.mjs';
import {samples} from './_shared/_artifact-pilot-samples-v492.mjs';
const KEY='equipment-v49/'+LOTTA;
const specs=[{instanceId:PILOT_ID,name:PILOT_NAME,catalogId:null,slotKey:'equipment.headNeck'},...samples];
const cap={'equipment.headNeck':3,'equipment.torso':5,'equipment.shouldersArms':4,'equipment.belt':5,'equipment.back':3,'equipment.legsShoes':4};
const fail=code=>{throw Object.assign(Error(code),{code});};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
export async function readExistingPilot(store,peek){
  let captured=null,reads=0;
  const scoped={async getWithMetadata(key,opts){if(key!==KEY||opts?.consistency!=='strong'||opts?.type!=='json'||++reads!==1)fail('PILOT_READ_SCOPE');const c=await store.getWithMetadata(key,opts);captured=c;return c;}};
  const view=await peek({store:scoped});
  if(!captured||typeof captured.etag!=='string'||!captured.etag||!validPilotState(view)||!Number.isSafeInteger(captured.data?.revision)||captured.data.revision<0)fail('PILOT_NOT_READY');
  const d=captured.data;
  if(d.lock||d.worker||d.conflict||d.lastError||view.sync?.pending!==0||view.sync?.status!=='synced'||!Array.isArray(d.queue)||d.queue.length||!validPilotState(d.value)||!validPilotState(d.confirmed)||!equal(pilotSignature(d.value),pilotSignature(d.confirmed)))fail('PILOT_NOT_SYNCED');
  return {etag:captured.etag,revision:d.revision,view};
}
export async function gasRead(fetcher=fetch,env=process.env){
  const url=String(env.CHARACTER_SERVICE_URL||'').trim(),writeSecret=String(env.CHARACTER_WRITE_SECRET||'').trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)||!writeSecret)fail('GAS_CONFIG_MISSING');
  let r;try{r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(20000),body:JSON.stringify({action:'v495c25-lotta-read',approval:'READ_ONLY_C25',writeSecret})});}catch(e){fail(['AbortError','TimeoutError'].includes(e?.name)?'GAS_TIMEOUT':'GAS_FETCH_FAILED');}
  if(!r.ok)fail('GAS_HTTP_ERROR');let out;try{out=await r.json();}catch{fail('GAS_NON_JSON');}
  if(out?.ok!==true)fail('GAS_REJECTED');return out;
}
const pilotSignature=v=>v.items.map(i=>[i.instanceId,i.equipped]).sort((a,b)=>a[0].localeCompare(b[0]));
const validCell=x=>typeof x==='string'&&/^[A-Z]{1,2}[1-9][0-9]{0,2}$/.test(x);
const storageCell=x=>/^AL(?:5[3-9]|[6-9][0-9]|[12][0-9]{2}|3[01][0-9]|32[0-8])$/.test(x);
function inSlot(cell,slot){const m=/^(AB|AL|AV)(\d+)$/.exec(cell);if(!m)return false;const bounds={'equipment.headNeck':['AB',40,42],'equipment.torso':['AL',40,44],'equipment.shouldersArms':['AV',40,43],'equipment.belt':['AB',45,49],'equipment.back':['AL',47,49],'equipment.legsShoes':['AV',46,49]}[slot];return !!bounds&&m[1]===bounds[0]&&+m[2]>=bounds[1]&&+m[2]<=bounds[2];}
export function reconcile(pilot,gas){
  if(!validPilotState(pilot)||pilot.sync?.pending!==0||pilot.sync?.status!=='synced')fail('PILOT_NOT_SYNCED');
  if(!exact(gas,['ok','view','playerSheetWrites','bankWrites'])||gas.ok!==true||gas.playerSheetWrites!==0||gas.bankWrites!==0)fail('INVALID_GAS_VIEW');
  const v=gas.view;
  if(!exact(v,['schemaVersion','ownerId','revision','capacity','freeStorage','entries','issues','readOnly','writeReadiness','authoritativeOwnership'])||v.schemaVersion!==1||v.ownerId!==LOTTA||v.readOnly!==true||v.authoritativeOwnership!==false||v.writeReadiness!=='NOT_VERIFIED'||typeof v.revision!=='string'||! /^[a-f0-9]{64}$/.test(v.revision)||!equal(v.capacity,cap)||!Number.isInteger(v.freeStorage)||v.freeStorage<0||v.freeStorage>276||!Array.isArray(v.entries)||v.entries.length>3030||!Array.isArray(v.issues)||v.issues.some(f=>typeof f!=='string'))fail('INVALID_GAS_VIEW');
  const owned=new Map(),refs=new Map(),cells=new Set(),review=[],blockers=new Set(v.issues);
  for(const e of v.entries){
    if(!exact(e,['cell','area','raw','quantity','catalogId','candidateIds','kind','instanceId','sourceCell','slotKey','flags'])||!validCell(e.cell)||cells.has(e.cell)||typeof e.raw!=='string'||typeof e.area!=='string'||!Array.isArray(e.flags)||e.flags.some(f=>typeof f!=='string')||!Array.isArray(e.candidateIds)||!['pilotOwned','pilotReference','legacyStack','legacyEquipment','review'].includes(e.kind))fail('INVALID_GAS_ENTRY');
    cells.add(e.cell);
    for(const f of e.flags)blockers.add(f);
    if(!['pilotOwned','pilotReference'].includes(e.kind)){review.push({cell:e.cell,kind:e.kind,raw:e.raw,quantity:e.quantity,catalogId:e.catalogId,candidateIds:e.candidateIds,flags:e.flags});blockers.add('LEGACY_REVIEW_REQUIRED');continue;}
    const spec=specs.find(s=>s.instanceId===e.instanceId),isOwned=e.kind==='pilotOwned',map=isOwned?owned:refs;
    if(!spec||map.has(e.instanceId)||e.raw!==spec.name||e.catalogId!==spec.catalogId||e.slotKey!==spec.slotKey||e.quantity!==1||!storageCell(e.sourceCell)|| (isOwned?(e.area!=='storage.amulets'||e.cell!==e.sourceCell):(!inSlot(e.cell,spec.slotKey)||e.area!==spec.slotKey)))fail('INVALID_MANAGED_ENTRY');
    map.set(e.instanceId,e);
  }
  if(v.freeStorage+owned.size+review.filter(e=>storageCell(e.cell)).length!==276)blockers.add('STORAGE_ACCOUNTING_REVIEW');
  const items=[];
  for(const spec of specs){
    const live=pilot.items.find(i=>i.instanceId===spec.instanceId),o=owned.get(spec.instanceId),r=refs.get(spec.instanceId);
    if(!live||!o)blockers.add('MANAGED_ID_MISSING');
    if(r&&(!o||r.sourceCell!==o.cell))blockers.add('REFERENCE_MISMATCH');
    if(live&&live.equipped!==!!r)blockers.add('EQUIPMENT_MISMATCH');
    if(o&&live){items.push({instanceId:spec.instanceId,catalogId:spec.catalogId,quantity:1,storageCell:o.cell,equipmentCell:r?.cell??null,equipped:live.equipped,testOnly:true});}
  }
  const matching=blockers.size===0;
  return {owner:LOTTA,matching,blockers:[...blockers].sort(),capacity:v.capacity,freeStorage:v.freeStorage,serverOwned:pilot.items.length,sheetOwned:owned.size,serverEquipped:pilot.items.filter(i=>i.equipped).length,sheetReferences:refs.size,items,review,sourceRevision:v.revision,readOnly:true,migrationAuthorized:false,playerSheetWrites:0,bankWrites:0,liveInventoryWrites:0};
}
export async function readAndCompare(readPilot,readGas){
  const before=await readPilot();const gas=await readGas();const after=await readPilot();
  if(before.etag!==after.etag||before.revision!==after.revision||!equal(before.view,after.view))fail('PILOT_CHANGED_DURING_READ');
  return {ok:true,...reconcile(after.view,gas),pilotRevision:after.revision};
}
export function createHandler(readPilot,readGas=gasRead){return async request=>{
  if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'AUTH_REQUIRED'},401);
    if(session.role!=='admin')return json({ok:false,error:'ADMIN_REQUIRED'},403);
    if(request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ORIGIN_REQUIRED'},403);
    if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-smoke')!=='V495C25')return json({ok:false,error:'APPROVAL_REQUIRED'},400);
    let body;try{const raw=await request.text();if(raw.length>128)fail('INVALID_READ_REQUEST');body=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_READ_REQUEST'},400);}
    if(!exact(body,['approval'])||body.approval!=='READ_ONLY_LOTTA')return json({ok:false,error:'INVALID_READ_REQUEST'},400);
    const out=await readAndCompare(readPilot,readGas);console.log('V495C25 LIVE READ '+JSON.stringify({owner:out.owner,matching:out.matching,blockers:out.blockers,serverOwned:out.serverOwned,sheetOwned:out.sheetOwned,serverEquipped:out.serverEquipped,sheetReferences:out.sheetReferences,liveInventoryWrites:0}));return json(out,200);
  }catch(e){const code=typeof e?.code==='string'&&/^[A-Z_]{1,60}$/.test(e.code)?e.code:'READ_FAILED';console.log('V495C25 BLOCKED '+code);return json({ok:false,error:code},409);}
};}
export default createHandler(async()=>{const {getCharacterDbStore}=await import('./_character-db/store.mjs');const {peekPilotCache}=await import('./_shared/_pilot-equipment-cache-v49.mjs');return readExistingPilot(getCharacterDbStore(),peekPilotCache);});
