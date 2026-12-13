// Isolated Lotta snapshot in Character DB, not a financial or canonical character write.
// A single ETag-guarded record prevents an older read from replacing a newer confirmed mutation.
import {randomUUID} from 'node:crypto';
import {pilotGas,LOTTA,PILOT_ID} from './_lotta-equipment-v49.mjs';
import {getCharacterDbStore} from '../_character-db/store.mjs';
const KEY='equipment-v49/'+LOTTA;
export const TTL=60_000;
const PENDING_MAX=10*60_000;
const opts={type:'json',consistency:'strong'};
const valid=v=>v?.ok===true&&v.characterId===LOTTA&&v.pilot===true&&Array.isArray(v.items)&&Array.isArray(v.eventItems);
const condition=current=>current?.etag?{onlyIfMatch:current.etag}:{onlyIfNew:true};
const checked=current=>{if(current&&!current.etag)throw Error('Серверное хранилище не подтвердило версию экипировки');return current;};
const get=async store=>checked(await store.getWithMetadata(KEY,opts));
function isPending(record,now){return !!record?.pending&&(!Number.isFinite(Number(record.startedAt))||now()-Number(record.startedAt)<PENDING_MAX);}
function busy(){const e=Error('Экипировка обновляется другой операцией. Повторите после её окончания.');e.code='PILOT_BUSY';return e;}
// Admin participant listings remain Blob-only: no new Google request.
export async function peekPilotCache({store=getCharacterDbStore()}={}){
  try{const record=(await get(store))?.data;return !record?.pending&&valid(record?.value)?record.value:null;}
  catch(e){console.warn('pilot cached view unavailable',e?.message);return null;}
}
export async function readPilotCache({fresh=false,store=getCharacterDbStore(),gas=pilotGas,now=Date.now}={}){
  let current, cacheReadable=true;
  try{current=await get(store);}catch(e){cacheReadable=false;console.warn('pilot cache read failed',e?.message);}
  const record=current?.data;
  if(!fresh&&!record?.pending&&valid(record?.value)&&now()-record.savedAt>=0&&now()-record.savedAt<TTL)return record.value;
  const started=now();
  const value=await gas();
  if(!valid(value))throw Error('Некорректный снимок экипировки');
  try{
    // Never publish over a write that began after this read. Expired pending markers
    // may be replaced after 10 minutes by a newly verified live snapshot.
    if(cacheReadable&&!isPending(record,now))await store.setJSON(KEY,{schemaVersion:1,savedAt:started,value},condition(current));
  }catch(e){console.warn('pilot cache write failed',e?.message);}
  return value;
}
// All participating server mutations use the same CAS marker. GAS still owns the
// authoritative equipment write; this is not a distributed database transaction.
export async function withPilotOperation(run,{store=getCharacterDbStore(),now=Date.now}={}){
  let claim;
  for(let n=0;n<4;n++){
    const current=await get(store);
    if(isPending(current?.data,now))throw busy();
    const marker={schemaVersion:1,pending:true,token:randomUUID(),startedAt:now()};
    const result=await store.setJSON(KEY,marker,condition(current));
    if(result?.modified===true&&result.etag){claim={etag:result.etag,marker};break;}
    if(result?.modified!==false)throw Error('Не подтверждена блокировка экипировки');
  }
  if(!claim)throw busy();
  let value,snapshot;
  try{value=await run(fresh=>{if(valid(fresh))snapshot=fresh;});return value;}
  finally{
    // On an ambiguous GAS error leave no old snapshot. On success save the
    // confirmed state immediately. Never overwrite another request's marker.
    const confirmed=valid(value)?value:snapshot;
    const next=valid(confirmed)?{schemaVersion:1,savedAt:now(),value:confirmed}:{schemaVersion:1,savedAt:0};
    try{
      const result=await store.setJSON(KEY,next,{onlyIfMatch:claim.etag});
      if(result?.modified!==true)console.warn('pilot cache release not confirmed');
    }catch(e){console.warn('pilot cache release failed',e?.message);}
  }
}
export async function mutatePilotCache(operation,instanceId,{store=getCharacterDbStore(),gas=pilotGas,assertUnlocked=async()=>{},now=Date.now}={}){
  if(!['equip','unequip'].includes(operation)||instanceId!==PILOT_ID)throw Error('Недопустимая операция экипировки');
  return withPilotOperation(async()=>{await assertUnlocked();return gas(operation,instanceId);},{store,now});
}
