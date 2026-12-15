import {samples,sampleIds,sampleNames} from './_artifact-pilot-samples-v492.mjs';
import {pilotStock} from './_artifact-stock-view-v495c26.mjs';
import {assertOwnedGraph} from './_artifact-ownership-v495b.mjs';
// Isolated V49 pilot. Never selects a character from untrusted item data.
export const LOTTA = 'lotta-farren';
export const PILOT_NAME = 'ТЕСТ V49 — не игровой амулет';
export const PILOT_ID = 'PILOT-V49-LOTTA-01';
export const isPilotEvent = e => /^ТЕСТ V49(?:\s|$)/u.test(String(e?.title||'').trim());
export const isTrialArtifact = i => i?.instanceId==='PILOT-V495C27-LOTTA-ART-0213'||[i?.name,i?.displayName].some(n=>typeof n==='string'&&(n.startsWith('ТЕСТ V49 — ART-0213')||n.startsWith('ТЕСТ V49 C7 — ')||n.startsWith('ТЕСТ V49 C8 — ')));
export const isPilotArtifact = i => isTrialArtifact(i) || i?.pilotArtifact === true || i?.name === PILOT_NAME || sampleNames.has(i?.name);
export const isPilotInstance = id => id===PILOT_ID || sampleIds.has(id);
export function publicPilotItems(items){return items.map(item=>{
  const sample=samples.find(s=>s.instanceId===item.instanceId);
  const stock=pilotStock(item);
  return sample?{...item,ownerId:LOTTA,stock,artifact:{id:sample.catalogId,name:sample.label,category:sample.category,slotKey:sample.slotKey,rarity:sample.rarity,mechanicsStatus:sample.mechanicsStatus,activeDrop:false}}:{...item,ownerId:LOTTA,stock};
});}
// Validate the owned/reference relationship before using an authoritative or cached response.
export function validPilotState(v){
  if(v?.ok!==true||v.characterId!==LOTTA||v.pilot!==true||!Array.isArray(v.items)||!Array.isArray(v.eventItems))return false;
  const owned=new Map();
  for(const item of v.items){
    if(!item||(item.ownerId!==undefined&&item.ownerId!==LOTTA)||!isPilotInstance(item.instanceId)||owned.has(item.instanceId)||typeof item.equipped!=='boolean')return false;
    const sample=samples.find(s=>s.instanceId===item.instanceId);
    if(sample?(item.catalogId!==sample.catalogId||item.name!==sample.name||item.category!==sample.category||item.equippable!==!!sample.slotKey||(!sample.slotKey&&item.equipped)):(item.name!==PILOT_NAME||item.category!=='Голова и шея'||item.catalogId!=null||item.equippable===false))return false;
    owned.set(item.instanceId,item);
  }
  const equipped=new Set();
  for(const item of v.eventItems.filter(isPilotArtifact)){
    const owner=owned.get(item.instanceId);const spec=samples.find(s=>s.instanceId===item.instanceId);
    if(!owner||(item.ownerId!==undefined&&item.ownerId!==LOTTA)||!owner.equipped||equipped.has(item.instanceId)||item.name!==owner.name||item.group!=='equipment'||item.areaKey!==(spec?spec.slotKey:'equipment.headNeck')||item.availableQuantity!==1)return false;
    equipped.add(item.instanceId);
  }
  if(![...owned.values()].every(item=>item.equipped===equipped.has(item.instanceId)))return false;
  // Bridge the existing pilot identities into the shared ownership graph in memory.
  // Do not migrate, duplicate or alter the durable V494 document or GAS references.
  try{
    return assertOwnedGraph(LOTTA,v.items.map(i=>({...i,ownerId:LOTTA,catalogId:i.catalogId??null})),v.eventItems.filter(isPilotArtifact).map(i=>({ownerId:LOTTA,instanceId:i.instanceId,slotKey:i.areaKey})),i=>{
      const spec=samples.find(s=>s.instanceId===i.instanceId);
      return spec?{catalogId:spec.catalogId,slotKey:spec.slotKey}:i.instanceId===PILOT_ID?{catalogId:null,slotKey:'equipment.headNeck'}:null;
    });
  }catch{return false;}
}

export const isLotta = id => id === LOTTA;
export function pilotActor(session, requested) {
  if (!session) return false;
  return session.role === 'admin' ? requested === LOTTA : session.cid === LOTTA && (!requested || requested === LOTTA);
}
export function pilotItems(items,event) {
  return (Array.isArray(items)?items:[]).filter(i=>!isTrialArtifact(i)&&(!isPilotArtifact(i)||isPilotEvent(event)));
}
export function pilotAutoItems(items,event) {
  return pilotItems(items,event).filter(i=>isPilotArtifact(i)&&i.group==='equipment').map(i=>({...i,selectedQuantity:1,selectedAt:new Date().toISOString()}));
}
export function pilotProjectLoadout(loadout,items,event) {
  const equipment=(Array.isArray(loadout?.equipment)?loadout.equipment:[]).filter(i=>!isPilotArtifact(i));
  const inventory=(Array.isArray(loadout?.inventory)?loadout.inventory:[]).filter(i=>!isPilotArtifact(i));
  equipment.push(...pilotAutoItems(items,event));
  return {equipment,inventory};
}
export function pilotRefreshLoadout(loadout,items,event) {
  const {equipment,inventory}=pilotProjectLoadout(loadout,items,event);
  if([...equipment,...inventory].filter(i=>!i.consumedAt).reduce((n,i)=>n+Math.max(1,Number(i.selectedQuantity)||1),0)>60)throw Error('Снаряжение Лотты превышает лимит 60 единиц');
  return {equipment,inventory};
}
// V4.9.4.1: only allowlisted diagnostics leave this boundary. Never log URLs,
// secrets, raw response bodies, request payloads or arbitrary remote exception text.
const GAS_ERRORS=new Map([
  ['Пилот доступен только Лотте','GAS_SYNC_UNSUPPORTED_OR_TARGET'],
  ['Неизвестное действие записи','GAS_ACTION_UNSUPPORTED'],
  ['Неверный секрет записи','GAS_WRITE_SECRET_REJECTED'],
  ['В Apps Script не настроено Script Property CHARACTER_WRITE_SECRET','GAS_WRITE_SECRET_NOT_CONFIGURED'],
  ['Недопустимый запрос синхронизации','GAS_INVALID_SYNC_REQUEST'],
  ['Инвентарь занят, повторите позже','GAS_LOCK_BUSY'],
  ['Структура записи изменилась','GAS_STRUCTURE_CHANGED'],
  ['Нестандартное содержимое объединённой строки','GAS_ROW_CHANGED'],
  ['Нет свободного подходящего места экипировки','GAS_NO_SLOT'],
  ['Ячейка недоступна для записи','GAS_CELL_PROTECTED'],
  ['Не подтверждён диапазон инвентаря','GAS_GRID_RANGE'],
  ['Не подтверждён лист инвентаря','GAS_GRID_SHEET'],
  ['Неизвестная или повреждённая запись пилота','GAS_INVALID_ITEM'],
  ['Некорректная запись хранилища','GAS_INVALID_STORAGE'],
  ['Дубликат экземпляра','GAS_DUPLICATE'],
  ['Запись без идентификатора','GAS_MISSING_ID'],
  ['Некорректная цель синхронизации','GAS_INVALID_TRANSITION'],
  ['Недопустимый экземпляр синхронизации','GAS_INVALID_INSTANCE'],
  ['Тестовый артефакт не найден','GAS_ITEM_NOT_FOUND'],
  ['Этот артефакт не экипируется','GAS_NOT_EQUIPPABLE'],
]);
const GAS_CODES=new Set([...GAS_ERRORS.values(),'GAS_URL_MISSING','GAS_SECRET_MISSING','GAS_FETCH_FAILED','GAS_TIMEOUT','GAS_NON_JSON','GAS_REJECTED','GAS_INVALID_STATE','GAS_WRITE_UNCONFIRMED','GAS_STATE_CONFLICT','GAS_UNKNOWN_ERROR']);
const gasFailure=(reason)=>Object.assign(Error('Сервис экипировки не подтвердил операцию ('+reason+')'),{pilotGasReason:reason});
export function pilotSyncReason(error){const c=error?.pilotGasReason;return GAS_CODES.has(c)||(typeof c==='string'&&/^GAS_HTTP_[1-5][0-9]{2}$/.test(c))?c:'GAS_UNKNOWN_ERROR';}
async function gasRequest(payload,fetcher,env,syncTimeoutMs=22000){
  const url=String(env.CHARACTER_SERVICE_URL||'').trim(),writeSecret=String(env.CHARACTER_WRITE_SECRET||'').trim();
  if(!url)throw gasFailure('GAS_URL_MISSING');
  if(!writeSecret)throw gasFailure('GAS_SECRET_MISSING');
  let r;
  try{r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',body:JSON.stringify({action:'v49-lotta-equipment',writeSecret,characterId:LOTTA,...payload}),...(payload.operation==='sync494'?{signal:AbortSignal.timeout(syncTimeoutMs)}:{})});}
  catch(e){throw gasFailure(['AbortError','TimeoutError'].includes(e?.name)?'GAS_TIMEOUT':'GAS_FETCH_FAILED');}
  if(!r.ok)throw gasFailure(Number.isInteger(r.status)&&r.status>=100&&r.status<=599?'GAS_HTTP_'+r.status:'GAS_REJECTED');
  let out;try{out=await r.json();}catch(e){throw gasFailure(['AbortError','TimeoutError'].includes(e?.name)?'GAS_TIMEOUT':'GAS_NON_JSON');}
  if(out?.ok===false){const reason=GAS_ERRORS.get(out.error)||(typeof out.error==='string'&&/^Не подтверждена запись: [A-Z]+[0-9]+$/.test(out.error)?'GAS_WRITE_UNCONFIRMED':'GAS_REJECTED');throw gasFailure(reason);}
  if(!validPilotState(out))throw gasFailure('GAS_INVALID_STATE');
  return out;
}
export async function pilotGas(operation='read',instanceId,fetcher=fetch,env=process.env) {
  if(!['read','equip','unequip'].includes(operation))throw Error('Недопустимая операция');
  if(operation!=='read'&&!isPilotInstance(instanceId))throw Error('Недопустимый экземпляр');
  return gasRequest({operation,instanceId},fetcher,env);
}
export async function pilotSyncGas(job,fetcher=fetch,env=process.env,timeoutMs=22000){
  if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>22000)throw Error('Недопустимый таймаут синхронизации');
  if(!['equip','unequip'].includes(job.operation)||!isPilotInstance(job.instanceId)||typeof job.before!=='string'||typeof job.after!=='string')throw Error('Недопустимая операция синхронизации');
  return gasRequest({operation:'sync494',instanceId:job.instanceId,desiredOperation:job.operation,before:job.before,after:job.after},fetcher,env,timeoutMs);
}
// Check the existing Lotta signups only. No writes in this function.
export async function hasActivePilot(signups,events) {
  const listed=await signups.list({prefix:'signups/'});
  const blobs=listed.blobs.filter(b=>b.key.endsWith('/'+LOTTA));
  // Bounded parallel reads; retain the same fail-closed check before mutation.
  for(let offset=0;offset<blobs.length;offset+=8){
    const batch=blobs.slice(offset,offset+8);
    const active=await Promise.all(batch.map(async blob=>{
      const signup=await signups.get(blob.key,{type:'json',consistency:'strong'});
      if(signup?.status!=='registered'||!signup.eventKey)return false;
      const event=await events.get(signup.eventKey,{type:'json',consistency:'strong'});
      return event?.status==='active'&&isPilotEvent(event);
    }));
    if(active.some(Boolean))return true;
  }
  return false;
}
