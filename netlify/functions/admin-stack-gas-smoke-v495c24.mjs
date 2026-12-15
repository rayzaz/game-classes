// Temporary admin-only end-to-end smoke. Only UUID-scoped synthetic data.
import {isDeepStrictEqual as equal} from 'node:util';
import {json,readSession} from './_shared/_auth.mjs';
import {createStackRepository} from './_shared/_artifact-stack-repository-v495c21.mjs';
import {assessStackImport} from './_shared/_artifact-stack-import-v495c22.mjs';
import {stackView} from './_shared/_artifact-stack-model-v495c20.mjs';
import {EQUIPMENT_SLOTS} from './_shared/_artifact-ownership-v495b.mjs';
export const TEST_STORE='sira-stack-gas-smoke-v495c24';
const phases=['init','queue','sync-grant','sync-spend','status','finish'];
const cap=Object.fromEntries(EQUIPMENT_SLOTS.map((s,i)=>[s,[3,5,4,5,3,4][i]]));
const ops=[{id:'TEST-GRANT',type:'grant',catalogId:'ART-0213',quantity:3},{id:'TEST-SPEND',type:'spend',catalogId:'ART-0213',quantity:2}];
const fail=code=>{throw Object.assign(Error(code),{code});};
const validRun=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
export async function gasCall(runId,phase,fetcher=fetch,env=process.env){
  if(!validRun(runId)||!['read','grant','spend'].includes(phase))fail('INVALID_TEST_REQUEST');
  const url=String(env.CHARACTER_SERVICE_URL||'').trim(),writeSecret=String(env.CHARACTER_WRITE_SECRET||'').trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)||!writeSecret)fail('GAS_CONFIG_MISSING');
  let r;try{r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(22000),body:JSON.stringify({action:'v495c24-stack-smoke',writeSecret,approval:'ISOLATED_C24',runId,phase})});}catch(e){fail(['AbortError','TimeoutError'].includes(e?.name)?'GAS_TIMEOUT':'GAS_FETCH_FAILED');}
  if(!r.ok)fail('GAS_HTTP_ERROR');let out;try{out=await r.json();}catch{fail('GAS_NON_JSON');}
  if(out?.ok!==true){const allowed=['TEST_NOT_PREPARED','TEST_RUN_MISMATCH','TEST_PHASE_MISMATCH','TEST_MIRROR_MISMATCH','TEST_JOURNAL_MISMATCH','TEST_LOCK_BUSY','STALE_INVENTORY','REGISTERED_WRITE_DENIED','NOT_TEST_BOOK','NO_WRITE_PERMISSION'];fail(allowed.includes(out?.error)?out.error:'GAS_REJECTED');}return out;
}
export function observed(runId,out,n){
  if(!exact(out,['ok','runId','receiptCount','view','replayed'])||out.ok!==true||out.runId!==runId||out.receiptCount!==n||typeof out.replayed!=='boolean'||!Number.isInteger(n)||n<0||n>2)fail('INVALID_GAS_OBSERVATION');
  const owner='smoke-c24-'+runId,p=assessStackImport(owner,out.view);
  if(!p.canPrepare||p.freeStorage!==274||!equal(p.capacity,cap)||p.rows.length!==2)fail('TEST_MIRROR_MISMATCH');
  for(const [cell,catalogId,q] of [['AL53','ART-0213',[12,15,13][n]],['AL54','ART-0192',12]]){
    const e=p.rows.find(r=>r.entry.cell===cell)?.entry;if(!e||e.catalogId!==catalogId||e.quantity!==q)fail('TEST_MIRROR_MISMATCH');
  }return p;
}
function assertState(s){
  if(!s||!equal(s.capacity,cap)||s.initial.length!==2||s.history.length>2||s.history.some((j,i)=>!equal(j.op,ops[i])))fail('INVALID_TEST_STATE');
  for(const id of ['ART-0213','ART-0192'])if(!s.initial.some(x=>x.catalogId===id&&x.quantity===12))fail('INVALID_TEST_STATE');
  for(const rows of [s.initial,s.confirmed,s.desired])if(rows.length!==2||rows.some(x=>x.equipment.length||x.reservations.length||!s.initial.some(y=>y.catalogId===x.catalogId&&y.stackId===x.stackId&&y.sourceId===x.sourceId)))fail('INVALID_TEST_STATE');
  return s;
}
function mirror(s,p){
  // C22 independently parses observed Google values. Preserve initial identity
  // only after checking both original cells, catalog IDs, full row count and quantities.
  const actual=new Map(p.proposed.entries.map(x=>[x.catalogId,x.quantity]));
  return {ownerId:s.ownerId,stacks:s.confirmed.map(x=>({...x,quantity:actual.get(x.catalogId)}))};
}
function summary(s){assertState(s);const v=stackView(s.ownerId,s);return {desired:v.find(x=>x.catalogId==='ART-0213').owned,confirmed:s.confirmed.find(x=>x.catalogId==='ART-0213').quantity,pending:s.history.length-s.ackCount,ackCount:s.ackCount,revision:s.revision};}
export async function runPhase(store,call,runId,phase){
  if(!validRun(runId)||!phases.includes(phase))fail('INVALID_TEST_REQUEST');
  if(!store||typeof store.getWithMetadata!=='function'||typeof store.setJSON!=='function'||typeof store.delete!=='function')fail('INVALID_TEST_STORE');
  const owner='smoke-c24-'+runId,key='artifact-stack-v495c21/'+owner;
  const guard=k=>{if(k!==key)fail('KEY_SCOPE');};
  const scoped={getWithMetadata(k,o){guard(k);return store.getWithMetadata(k,o);},setJSON(k,v,o){guard(k);return store.setJSON(k,v,o);}};
  const repo=createStackRepository(scoped,{approvedOwners:[owner]});let s=await repo.read(owner),out={};
  if(s)assertState(s);
  if(phase==='init'){
    if(!s){const p=observed(runId,await call(runId,'read'),0);s=await repo.initialize(owner,p.proposed.entries,p.proposed.capacity);}
  }else{
    if(!s)fail('NOT_INITIALIZED');
    if(phase==='queue'){
      for(const op of ops){s=(await repo.change(owner,s.revision,op)).state;assertState(s);}
    }else if(phase==='sync-grant'||phase==='sync-spend'){
      const i=phase==='sync-grant'?0:1;
      if(s.history.length!==2||s.ackCount<i)fail('TEST_PHASE_MISMATCH');
      if(s.ackCount<=i){
        const head=await repo.pendingHead(owner);if(head?.receipt?.op?.id!==ops[i].id)fail('TEST_PHASE_MISMATCH');
        const gas=await call(runId,i===0?'grant':'spend'),p=observed(runId,gas,i+1);
        s=(await repo.confirmHead(owner,ops[i].id,mirror(s,p))).state;out={gasReceiptCount:i+1,gasReplayed:gas.replayed};
      }else out={alreadyConfirmed:true};
    }else if(phase==='finish'){
      if(s.ackCount!==2||s.history.length!==2)fail('TEST_PHASE_MISMATCH');
      const p=observed(runId,await call(runId,'read'),2);
      if(!equal(mirror(s,p).stacks,s.confirmed))fail('TEST_MIRROR_MISMATCH');
      const final=summary(s);guard(key);await store.delete(key);
      if(await scoped.getWithMetadata(key,{type:'json',consistency:'strong'})!==null)fail('TEST_CLEANUP_FAILED');
      return {ok:true,runId,phase,...final,gasReceiptCount:2,cleanup:true,syntheticMirror:false,playerSheetWrites:0,bankWrites:0,liveInventoryWrites:0};
    }
  }
  return {ok:true,runId,phase,...summary(s),...out,playerSheetWrites:0,bankWrites:0,liveInventoryWrites:0};
}
export function createHandler(openStore,call=gasCall){return async request=>{
  if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'AUTH_REQUIRED'},401);
    if(session.role!=='admin')return json({ok:false,error:'ADMIN_REQUIRED'},403);
    if(request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ORIGIN_REQUIRED'},403);
    if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-smoke')!=='V495C24')return json({ok:false,error:'APPROVAL_REQUIRED'},400);
    let body;try{const raw=await request.text();if(raw.length>256)fail('INVALID_TEST_REQUEST');body=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_TEST_REQUEST'},400);}
    if(!exact(body,['approval','runId','phase'])||body.approval!=='RUN_ISOLATED_GAS_SMOKE'||!validRun(body.runId)||!phases.includes(body.phase))return json({ok:false,error:'INVALID_TEST_REQUEST'},400);
    const out=await runPhase(await openStore(),call,body.runId,body.phase);console.log('V495C24 GAS SMOKE '+JSON.stringify(out));return json(out,200);
  }catch(e){const code=typeof e?.code==='string'&&/^[A-Z_]{1,60}$/.test(e.code)?e.code:'TEST_FAILED';console.log('V495C24 BLOCKED '+code);return json({ok:false,error:code},409);}
};}
export default createHandler(async()=>{const {getStore}=await import('@netlify/blobs');return getStore({name:TEST_STORE,consistency:'strong'});});
