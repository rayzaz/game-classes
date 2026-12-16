// V4.9.4: authoritative pilot state and durable outbox in one ETag-protected blob.
// The sheet is a mirror of managed equipment. Never discard an unconfirmed intent.
import {randomUUID} from 'node:crypto';
import {c8state,c8op,c8eq,c8hash,c8replay,c8view,c8job,c8checkJob,c8mirror,c8confirm,c8gas,C8_SPEC} from './_lotta-stock-v495c8.mjs';
import {c7eq,c7state,c7enqueue,c7job,c7checkJob,c7confirm,c7view,c7gas} from './_lotta-stock-v495c7.mjs';
import {trialActive,verifyTrial,queueTrial,makeTrialJob,checkTrialJob,confirmTrial,trialView,trialGas} from './_lotta-stack-test-v495c27.mjs';
import {pilotGas,pilotSyncGas,pilotSyncReason,LOTTA,PILOT_ID,isPilotInstance,isPilotArtifact,validPilotState} from './_lotta-equipment-v49.mjs';
import {samples} from './_artifact-pilot-samples-v492.mjs';
import {getCharacterDbStore} from '../_character-db/store.mjs';
const KEY='equipment-v49/'+LOTTA;
const LEASE=10*60_000, MAX_QUEUE=32;
const opts={type:'json',consistency:'strong'};
const condition=c=>c?{onlyIfMatch:c.etag}:{onlyIfNew:true};
const fail=(message,code='PILOT_BUSY')=>Object.assign(Error(message),{code});
const busy=()=>fail('Экипировка обновляется другой операцией. Повторите после её окончания.');
const alive=(lease,now)=>!!lease&&(!Number.isFinite(lease.at)||now()-lease.at<LEASE);
const get=async store=>{const c=await store.getWithMetadata(KEY,opts);if(c&&!c.etag)throw Error('Не подтверждена версия экипировки');return c;};
async function put(store,c,data){const r=await store.setJSON(KEY,data,condition(c));if(r?.modified===true&&r.etag)return true;if(r?.modified===false)return false;throw Error('Не подтверждена запись экипировки');}
const sig=v=>JSON.stringify(v.items.map(i=>[i.instanceId,i.equipped]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0));
const slotOf=i=>i.instanceId===PILOT_ID?'equipment.headNeck':samples.find(s=>s.instanceId===i.instanceId)?.slotKey;
const limit={'equipment.headNeck':3,'equipment.torso':5,'equipment.shouldersArms':4,'equipment.belt':5,'equipment.back':3,'equipment.legsShoes':4};
const category={'equipment.headNeck':'Голова / шея','equipment.torso':'Торс','equipment.shouldersArms':'Плечи / руки','equipment.belt':'Пояс','equipment.back':'Спина','equipment.legsShoes':'Ноги / обувь'};
function normalized(value){
  if(!validPilotState(value))throw Error('Некорректный снимок экипировки');
  const items=value.items.map(i=>({...i}));
  const eventItems=value.eventItems.filter(i=>!isPilotArtifact(i));
  for(const i of items.filter(i=>i.equipped)){
    const areaKey=slotOf(i),spec=samples.find(s=>s.instanceId===i.instanceId);
    if(!areaKey)throw Error('Недопустимый слот');
    eventItems.push({id:'v494:'+i.instanceId,instanceId:i.instanceId,name:i.name,displayName:spec?'ТЕСТ — '+spec.label:i.name,category:category[areaKey],areaKey,group:'equipment',availableQuantity:1,pilotArtifact:true});
  }
  return {ok:true,characterId:LOTTA,pilot:true,items,eventItems};
}
function change(value,op,id){
  const item=value.items.find(i=>i.instanceId===id),slot=item&&slotOf(item);
  if(!item||!slot||item.equippable===false)throw fail('Артефакт не найден или не экипируется','PILOT_INVALID');
  if(item.equipped===(op==='equip'))return value;
  if(op==='equip'){
    // Physical capacity, not a new game balance rule. Sheet still checks actual cells.
    const used=value.eventItems.filter(i=>i.group==='equipment'&&i.areaKey===slot).length;
    if(used>=limit[slot])throw fail('Нет свободного места в категории','PILOT_INVALID');
  }
  const items=value.items.map(i=>i.instanceId===id?{...i,equipped:op==='equip'}:i);
  // Rebuild managed descriptors from desired state; legacy descriptors remain untouched.
  const old=value.eventItems.filter(i=>!isPilotArtifact(i));
  const provisional={...value,items,eventItems:old};
  for(const i of items.filter(i=>i.equipped))provisional.eventItems.push({id:'v494:'+i.instanceId,instanceId:i.instanceId,name:i.name,group:'equipment',areaKey:slotOf(i),availableQuantity:1,pilotArtifact:true});
  return normalized(provisional);
}
function verify(r){
  if(r?.schemaVersion!==2||!validPilotState(r.value)||!validPilotState(r.confirmed)||!Array.isArray(r.queue)||r.queue.length>MAX_QUEUE)throw Error('Повреждено серверное состояние экипировки');
  if(r.stockTrial){verifyTrial(r.stockTrial);const pending=r.stockTrial.history.length-r.stockTrial.ackCount;if(r.queue.filter(q=>q.operation==='stack-test').length!==pending|| (trialActive(r.stockTrial)&&r.queue.length!==pending))throw Error('Повреждена очередь тестового стека');}
  const c7=c7state(r.stockC7),c7pending=c7.history.length-c7.ack;
  if(r.queue.filter(q=>q.operation==='stack-c7').length!==c7pending||c7pending&&r.queue.length!==1||r.stockC7&&r.stockTrial?.ackCount!==4)throw Error('C7_QUEUE_INVALID');
  const c8=c8state(r.stockC8),c8pending=c8.history.length-c8.ack;
  if(r.queue.filter(q=>q.operation==='stack-c8').length!==c8pending||c8pending&&r.queue.length!==1||r.stockC8&&(!r.stockC7||c7.ack<1||c7.ack!==c7.history.length||c7view(c7).items.some(x=>x.quantity!==0)||r.stockTrial?.ackCount!==4))throw Error('C8_QUEUE_INVALID');
  let expected=sig(r.confirmed);const ids=new Set();
  for(const q of r.queue){if(q?.operation==='stack-c8'){c8checkJob(c8,q,expected);if(ids.has(q.id))throw Error('C8_QUEUE_INVALID');ids.add(q.id);continue;}if(q?.operation==='stack-c7'){c7checkJob(c7,q,expected);if(ids.has(q.id))throw Error('C7_QUEUE_INVALID');ids.add(q.id);continue;}if(q?.operation==='stack-test'){if(!r.stockTrial||q.before!==expected||ids.has(q.id))throw Error('Повреждена очередь тестового стека');checkTrialJob(r.stockTrial,q);ids.add(q.id);continue;}if(!q||typeof q.id!=='string'||ids.has(q.id)||!['equip','unequip'].includes(q.operation)||!isPilotInstance(q.instanceId)||q.before!==expected||typeof q.after!=='string')throw Error('Повреждена очередь экипировки');const pairs=JSON.parse(expected),item=pairs.find(i=>i[0]===q.instanceId);if(!item||item[1]===(q.operation==='equip'))throw Error('Некорректный переход очереди');item[1]=q.operation==='equip';if(JSON.stringify(pairs)!==q.after)throw Error('Некорректная цель очереди');ids.add(q.id);expected=q.after;}
  if(expected!==sig(r.value))throw Error('Очередь не соответствует экипировке');
  if(r.worker&&r.worker.jobId!==r.queue[0]?.id)throw Error('Повреждена блокировка синхронизации');
  return r;
}
const syncReason=(error,conflict)=>conflict?'GAS_STATE_CONFLICT':typeof error?.message==='string'&&/^C8_[A-Z0-9_]{1,60}$/.test(error.message)?error.message:pilotSyncReason(error);
const view=r=>({...r.value,stockC7:c7view(r.stockC7),stockC8:c8view(r.stockC8),...(r.stockTrial?{stockTrial:trialView(r.stockTrial)}:{}),sync:{pending:r.queue.length,status:r.conflict?'conflict':r.lastError?'retry':r.queue.length?'pending':'synced',lastSyncedAt:r.lastSyncedAt||null,reason:r.lastReason||null}});
function newRecord(v,now){const value=normalized(v);return {schemaVersion:2,value,confirmed:value,queue:[],lastSyncedAt:now(),revision:0};}
async function ensure(store,gas,now){
  for(let n=0;n<6;n++){
    const c=await get(store),r=c?.data;
    if(r?.schemaVersion===2)return {c,r:verify(r)};
    if(r&&r.schemaVersion!==1)throw Error('Неизвестный формат экипировки');
    if(r?.pending)throw busy(); // No migration over an old in-flight operation; manual review required.
    const value=await gas();const next=newRecord(value,now);
    if(await put(store,c,next))continue;
  }throw busy();
}
async function edit(store,fn){for(let n=0;n<12;n++){const c=await get(store),r=verify(c?.data),next=fn(r);if(!next)return r;if(await put(store,c,next))return next;}throw busy();}
export async function peekPilotCache({store=getCharacterDbStore()}={}){
  try{const c=await get(store);return c?.data?.schemaVersion===2?view(verify(c.data)):null;}catch(e){console.warn('V494 cached view unavailable',e?.message);return null;}
}
// Server-only rollout proof from the same strongly consistent, validated record.
// This does not mutate state or return the history through any public API.
export async function peekPilotRolloutProof({store=getCharacterDbStore()}={}){
  const c=await get(store);if(!c||c.data?.schemaVersion!==2)return null;
  const r=verify(c.data),c7=c7state(r.stockC7),c8=c8state(r.stockC8);
  return {view:view(r),c7History:c7.history.slice(0,c7.ack),c8History:c8.history.slice(0,c8.ack)};
}
export async function readPilotCache({fresh=false,store=getCharacterDbStore(),gas=pilotGas,now=Date.now}={}){
  const {c,r}=await ensure(store,gas,now);
  if(!fresh||r.queue.length||alive(r.lock,now)||r.worker||trialActive(r.stockTrial))return view(r);
  const next=normalized(await gas());
  // A manual refresh imports sheet changes only when there are no unsynced operations.
  const updated={...r,value:next,confirmed:next,lastSyncedAt:now(),revision:r.revision+1};
  if(await put(store,c,updated))return view(updated);
  return view(verify((await get(store)).data));
}
export async function withPilotOperation(run,{store=getCharacterDbStore(),gas=pilotGas,now=Date.now}={}){
  await ensure(store,gas,now);
  const token=randomUUID();
  const claim=await edit(store,r=>{if(alive(r.lock,now))throw busy();return {...r,lock:{token,at:now()}};});
  try{return await run(()=>{},view(claim),token);}
  finally{try{await edit(store,r=>{if(r.lock?.token!==token)return null;const next={...r};delete next.lock;return next;});}catch(e){console.error('V494 lock release failed',e?.message);}}
}
export async function mutatePilotCache(operation,instanceId,{store=getCharacterDbStore(),gas=pilotGas,assertUnlocked=async()=>{},now=Date.now}={}){
  if(!['equip','unequip'].includes(operation)||!isPilotInstance(instanceId))throw fail('Недопустимая операция экипировки','PILOT_INVALID');
  return withPilotOperation(async(_publish,_state,token)=>{
    await assertUnlocked();
    const r=await edit(store,r=>{
      if(r.lock?.token!==token)throw busy();
      if(r.queue.some(q=>['stack-c7','stack-c8'].includes(q.operation)))throw fail('Дождитесь синхронизации тестового имущества.','PILOT_SYNC');
      if(trialActive(r.stockTrial))throw fail('Проводится тест количества. Экипировка временно зафиксирована.','PILOT_SYNC');
      if(r.conflict)throw fail('Конфликт синхронизации с таблицей. Требуется проверка администратора.','PILOT_SYNC');
      if(operation==='equip'&&!r.value.items.find(i=>i.instanceId===instanceId)?.equipped){const sourceItem=r.value.items.find(i=>i.instanceId===instanceId),slot=sourceItem&&slotOf(sourceItem);const oldCount=r.value.eventItems.filter(i=>i.group==='equipment'&&i.areaKey===slot).length,newCount=c8view(r.stockC8).items.filter(i=>i.slotKey===slot).reduce((n,i)=>n+i.equipped,0);if(oldCount+newCount>=limit[slot])throw fail('Нет свободного места в категории','PILOT_INVALID');}
      const value=change(r.value,operation,instanceId);if(value===r.value)return null;
      if(r.queue.length>=MAX_QUEUE)throw fail('Очередь заполнена. Дождитесь синхронизации.','PILOT_SYNC');
      const job={id:randomUUID(),operation,instanceId,before:sig(r.value),after:sig(value),createdAt:now()};
      return {...r,value,queue:[...r.queue,job],revision:r.revision+1};
    });return view(r);
  },{store,gas,now});
}
export function requirePilotSynced(value){if(value?.stockTrial?.active)throw fail('Завершите тест количества перед началом ивента.','PILOT_BUSY');if(value?.sync?.status!=='synced'||value.sync.pending)throw fail('Дождитесь синхронизации экипировки с таблицей перед началом ивента.','PILOT_BUSY');return value;}
// Admin-only fixed sequence. Uses the same CAS, lock and queue as equipment.
export async function mutatePilotTrial(step,{store=getCharacterDbStore(),assertUnlocked=async()=>{},preflight=job=>trialGas(job),now=Date.now}={}){
  const existing=await get(store);if(existing?.data?.schemaVersion!==2)throw fail('PILOT_NOT_INITIALIZED','PILOT_SYNC');verify(existing.data);
  return withPilotOperation(async(_publish,_state,token)=>{
    await assertUnlocked();
    if(!_state.stockTrial){
      if(step!==1||_state.sync.pending||_state.sync.status!=='synced'||_state.items.length!==8||_state.items.filter(i=>i.equipped).length!==7)throw fail('PILOT_NOT_READY','PILOT_SYNC');
      const check=await preflight({step:0,before:sig(_state)});
      if(!validPilotState(check)||sig(check)!==sig(_state)||check.trialStep!==0||check.trialQuantity!==0||check.trialCell!=='AL61'||check.trialId!=='PILOT-V495C27-LOTTA-ART-0213'||check.trialReceiptCount!==0)throw fail('TRIAL_PREFLIGHT_FAILED','PILOT_SYNC');
    }
    const r=await edit(store,r=>{
      if(r.lock?.token!==token||r.conflict||r.lastError||r.worker)throw fail('PILOT_NOT_SYNCED','PILOT_SYNC');
      if(!r.stockTrial&&(r.queue.length||r.value.items.length!==8||r.value.items.filter(i=>i.equipped).length!==7))throw fail('PILOT_BASELINE_CHANGED','PILOT_SYNC');
      const p=queueTrial(r.stockTrial,step);if(p.replayed)return null;
      if(r.queue.length)throw fail('PILOT_NOT_SYNCED','PILOT_SYNC');
      const job=makeTrialJob(p.state,sig(r.value),now);
      return {...r,stockTrial:p.state,queue:[job],revision:r.revision+1};
    });return view(r);
  },{store,now});
}
// C7 uses the same lock, queue and CAS record, never creates a second inventory.
export async function mutatePilotStockC7(input,{store=getCharacterDbStore(),assertUnlocked=async()=>{},preflight=job=>c7gas(job),now=Date.now}={}){
  const existing=await get(store);if(existing?.data?.schemaVersion!==2)throw fail('PILOT_NOT_INITIALIZED','PILOT_SYNC');verify(existing.data);
  return withPilotOperation(async(_publish,_state,token)=>{
    await assertUnlocked();
    const current=(await get(store)).data;verify(current);
    if(current.lock?.token!==token||current.stockTrial?.ackCount!==4||current.value.items.length!==8)throw fail('C7_PILOT_NOT_READY','PILOT_SYNC');
    const p=c7enqueue(current.stockC7,input);if(p.replayed)return view(current);if(current.stockC8)throw fail('C7_CLOSED_BY_C8','PILOT_SYNC');
    if(current.queue.length||current.worker||current.conflict||current.lastError)throw fail('C7_WAIT_SYNC','PILOT_SYNC');
    const signature=sig(current.value),check=await preflight({before:signature,sequence:p.state.ack,op:null});
    if(!validPilotState(check)||sig(check)!==signature||check.c7Sequence!==p.state.ack||!c7eq(check.c7History,c7state(current.stockC7).history)||JSON.stringify(check.c7Quantities)!==JSON.stringify(c7view(current.stockC7).items.map(x=>x.confirmedQuantity)))throw fail('C7_PREFLIGHT_FAILED','PILOT_SYNC');
    const result=await edit(store,r=>{if(r.lock?.token!==token||r.queue.length||r.worker||r.conflict||r.lastError||sig(r.value)!==signature||!c7eq(r.stockC7??null,current.stockC7??null))throw busy();return {...r,stockC7:p.state,queue:[c7job(p.state,signature,now)],revision:r.revision+1};});return view(result);
  },{store,now});
}
// C8 uses the same durable record, lease and FIFO; no implicit new owner.
export async function mutatePilotStockC8(input,{store=getCharacterDbStore(),assertUnlocked=async()=>{},preflight=job=>c8gas(job),now=Date.now}={}){
 const op=c8op(input),existing=await get(store);if(existing?.data?.schemaVersion!==2)throw fail('PILOT_NOT_INITIALIZED','PILOT_SYNC');verify(existing.data);
 return withPilotOperation(async(_publish,_state,token)=>{
  const current=(await get(store)).data;verify(current);const s=c8state(current.stockC8),old=s.history.find(r=>r.op.id===op.id);if(old){if(!c8eq(old.op,op))throw fail('C8_ID_REUSED','PILOT_SYNC');return view(current);}
  await assertUnlocked();
  if(current.lock?.token!==token||current.stockTrial?.ackCount!==4||current.value.items.length!==8||!current.stockC7||c7state(current.stockC7).ack<1||c7view(current.stockC7).items.some(x=>x.quantity!==0)||current.queue.length||current.worker||current.conflict||current.lastError||s.ack!==s.history.length)throw fail('C8_PILOT_NOT_READY','PILOT_SYNC');
  if(s.history.length>=4096)throw fail('C8_JOURNAL_FULL','PILOT_SYNC');
  const signature=sig(current.value),check=await preflight({before:signature,sequence:s.ack+1,previousHash:c8hash(s.history),op});
  if(!validPilotState(check)||sig(check)!==signature||!c8eq(check.c7History,c7state(current.stockC7).history)||!c8eq(check.c8Receipt?.op,op))throw fail('C8_PREFLIGHT_FAILED','PILOT_SYNC');
  c8mirror(s.history,check);const next={history:[...s.history,check.c8Receipt],ack:s.ack};c8state(next);
  const result=await edit(store,r=>{if(r.lock?.token!==token||r.queue.length||r.worker||r.conflict||r.lastError||sig(r.value)!==signature||!c8eq(r.stockC8??null,current.stockC8??null)||!c8eq(r.stockC7,current.stockC7))throw busy();return {...r,stockC8:next,queue:[c8job(next,signature,now)],revision:r.revision+1};});return view(result);
 },{store,now});
}
// One FIFO job per scheduled invocation. Failed / timed-out calls retain the intent.
// Sheet-side compare-and-apply makes retry after an ambiguous response idempotent.
export async function runPilotSync({store=getCharacterDbStore(),syncGas=job=>job.operation==='stack-c8'?c8gas(job):job.operation==='stack-c7'?c7gas(job):job.operation==='stack-test'?trialGas(job):pilotSyncGas(job),now=Date.now}={}){
  const c=await get(store);if(c?.data?.schemaVersion!==2)return {status:'not_initialized'};
  const token=randomUUID();let job;
  const claim=await edit(store,r=>{
    job=undefined;
    if(!r.queue.length||alive(r.lock,now)||alive(r.worker,now)||(r.retryAt||0)>now())return null;
    job=r.queue[0];return {...r,worker:{token,at:now(),jobId:job.id}};
  });
  if(!job||claim.worker?.token!==token){
    const reason=!claim.queue.length?'empty':alive(claim.lock,now)?'operation_lock':alive(claim.worker,now)?'worker_lease':(claim.retryAt||0)>now()?'retry_backoff':'claim_lost';
    const until=reason==='operation_lock'?claim.lock.at+LEASE:reason==='worker_lease'?claim.worker.at+LEASE:reason==='retry_backoff'?claim.retryAt:0;
    return {status:'idle',pending:claim.queue.length,reason,waitMs:Number.isFinite(until)?Math.max(0,until-now()):null,attempts:claim.attempts||0};
  }
  let live,error,conflict=false;
  try{
    live=await syncGas(job);
    if(!validPilotState(live))throw Error('Некорректный ответ синхронизации');
    conflict=live.syncConflict===true||sig(live)!==job.after;
    if(!conflict&&job.operation==='stack-test'){try{confirmTrial(claim.stockTrial,job,live);}catch(e){conflict=true;}}
    if(!conflict&&job.operation==='stack-c7'){try{c7confirm(claim.stockC7,job,live);}catch(e){conflict=true;}}
    if(!conflict&&job.operation==='stack-c8'){try{c8confirm(claim.stockC8,job,live);if(!c8eq(live.c7History,c7state(claim.stockC7).history))throw Error('C8_C7_CHANGED');}catch(e){conflict=true;}}
    if(conflict)throw Error('Состояние таблицы отличается от ожидаемого');
  }catch(e){error=e;}
  const final=await edit(store,r=>{
    if(r.worker?.token!==token||r.queue[0]?.id!==job.id)return null;
    const next={...r};delete next.worker;
    if(error){next.lastError=true;next.lastReason=syncReason(error,conflict);next.conflict=conflict||!!r.conflict;next.attempts=(r.attempts||0)+1;next.retryAt=now()+Math.min(300_000,15_000*2**Math.min(next.attempts,5));return next;}
    if(job.operation==='stack-test')next.stockTrial=confirmTrial(r.stockTrial,job,live);
    if(job.operation==='stack-c7')next.stockC7=c7confirm(r.stockC7,job,live);
    if(job.operation==='stack-c8')next.stockC8=c8confirm(r.stockC8,job,live);
    next.confirmed=normalized(live);next.queue=r.queue.slice(1);next.lastSyncedAt=now();next.attempts=0;delete next.retryAt;delete next.lastError;delete next.lastReason;delete next.conflict;
    // Preserve all accepted later intents; refresh only legacy descriptors from the sheet.
    next.value=normalized({...r.value,eventItems:[...live.eventItems.filter(i=>!isPilotArtifact(i)),...r.value.eventItems.filter(isPilotArtifact)]});
    return next;
  });
  const acknowledged=!final.queue.some(q=>q.id===job.id);
  return {status:error?(conflict?'conflict':'retry'):acknowledged?'synced':'ack_pending',pending:final.queue.length,operation:job.operation,attempts:final.attempts||0,...(error?{reason:syncReason(error,conflict),retryInMs:Math.max(0,(final.retryAt||0)-now())}:{})};
}

// V495A: bounded FIFO drain. Each individual job retains the V4941 CAS/lease,
// compare-and-apply and acknowledged-prefix semantics. No parallel GAS writes.
// A soft budget leaves headroom for Blob acknowledgement and function teardown.
export async function runPilotSyncBatch({store=getCharacterDbStore(),syncGas=(job,timeoutMs)=>job.operation==='stack-c8'?c8gas(job,fetch,process.env,timeoutMs):job.operation==='stack-c7'?c7gas(job,fetch,process.env,timeoutMs):job.operation==='stack-test'?trialGas(job,fetch,process.env,timeoutMs):pilotSyncGas(job,fetch,process.env,timeoutMs),now=Date.now,onResult=()=>{}}={}){
  const started=now(),deadline=started+25000;
  let processed=0,last=null,stop='max_jobs';
  for(let i=0;i<3;i++){
    const timeoutMs=Math.min(22000,Math.floor(deadline-now()-3000));
    if(timeoutMs<8000){stop='time_budget';break;}
    last=await runPilotSync({store,now,syncGas:job=>{
      const remaining=Math.min(timeoutMs,Math.floor(deadline-now()-3000));
      if(remaining<1000)throw Object.assign(Error('Sync budget exhausted'),{pilotGasReason:'GAS_TIMEOUT'});
      return syncGas(job,remaining);
    }});
    onResult(last);
    if(last.status!=='synced'){stop=last.reason||last.status;break;}
    processed++;
    if(last.pending===0){stop='empty';break;}
  }
  return {processed,pending:last?.pending??null,stop,elapsedMs:now()-started};
}
