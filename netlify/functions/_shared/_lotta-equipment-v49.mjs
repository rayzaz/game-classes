import {samples,sampleIds,sampleNames} from './_artifact-pilot-samples-v492.mjs';
// Isolated V49 pilot. Never selects a character from untrusted item data.
export const LOTTA = 'lotta-farren';
export const PILOT_NAME = 'ТЕСТ V49 — не игровой амулет';
export const PILOT_ID = 'PILOT-V49-LOTTA-01';
export const isPilotEvent = e => /^ТЕСТ V49(?:\s|$)/u.test(String(e?.title||'').trim());
export const isPilotArtifact = i => i?.pilotArtifact === true || i?.name === PILOT_NAME || sampleNames.has(i?.name);
export const isPilotInstance = id => id===PILOT_ID || sampleIds.has(id);
export function publicPilotItems(items){return items.map(item=>{
  const sample=samples.find(s=>s.instanceId===item.instanceId);
  return sample?{...item,artifact:{id:sample.catalogId,name:sample.label,category:sample.category,slotKey:sample.slotKey,rarity:sample.rarity,mechanicsStatus:sample.mechanicsStatus,activeDrop:false}}:item;
});}
// Validate the owned/reference relationship before using an authoritative or cached response.
export function validPilotState(v){
  if(v?.ok!==true||v.characterId!==LOTTA||v.pilot!==true||!Array.isArray(v.items)||!Array.isArray(v.eventItems))return false;
  const owned=new Map();
  for(const item of v.items){
    if(!item||!isPilotInstance(item.instanceId)||owned.has(item.instanceId)||typeof item.equipped!=='boolean')return false;
    const sample=samples.find(s=>s.instanceId===item.instanceId);
    if(sample?(item.catalogId!==sample.catalogId||item.name!==sample.name||item.category!==sample.category||item.equippable!==!!sample.slotKey||(!sample.slotKey&&item.equipped)):(item.name!==PILOT_NAME||item.category!=='Голова и шея'))return false;
    owned.set(item.instanceId,item);
  }
  const equipped=new Set();
  for(const item of v.eventItems.filter(isPilotArtifact)){
    const owner=owned.get(item.instanceId);const spec=samples.find(s=>s.instanceId===item.instanceId);
    if(!owner||!owner.equipped||equipped.has(item.instanceId)||item.name!==owner.name||item.group!=='equipment'||item.areaKey!==(spec?spec.slotKey:'equipment.headNeck')||item.availableQuantity!==1)return false;
    equipped.add(item.instanceId);
  }
  return [...owned.values()].every(item=>item.equipped===equipped.has(item.instanceId));
}

export const isLotta = id => id === LOTTA;
export function pilotActor(session, requested) {
  if (!session) return false;
  return session.role === 'admin' ? requested === LOTTA : session.cid === LOTTA && (!requested || requested === LOTTA);
}
export function pilotItems(items,event) {
  return (Array.isArray(items)?items:[]).filter(i=>!isPilotArtifact(i)||isPilotEvent(event));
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
async function gasRequest(payload,fetcher,env){
  const url=env.CHARACTER_SERVICE_URL,writeSecret=env.CHARACTER_WRITE_SECRET;
  if(!url||!writeSecret)throw Error('Сервис экипировки не настроен');
  const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',body:JSON.stringify({action:'v49-lotta-equipment',writeSecret,characterId:LOTTA,...payload})});
  let out;try{out=await r.json();}catch{throw Error('Сервис экипировки вернул некорректный ответ');}
  if(!r.ok||!validPilotState(out))throw Error('Сервис экипировки не подтвердил операцию. Обновите состояние и проверьте таблицу.');
  return out;
}
export async function pilotGas(operation='read',instanceId,fetcher=fetch,env=process.env) {
  if(!['read','equip','unequip'].includes(operation))throw Error('Недопустимая операция');
  if(operation!=='read'&&!isPilotInstance(instanceId))throw Error('Недопустимый экземпляр');
  return gasRequest({operation,instanceId},fetcher,env);
}
export async function pilotSyncGas(job,fetcher=fetch,env=process.env){
  if(!['equip','unequip'].includes(job.operation)||!isPilotInstance(job.instanceId)||typeof job.before!=='string'||typeof job.after!=='string')throw Error('Недопустимая операция синхронизации');
  return gasRequest({operation:'sync494',instanceId:job.instanceId,desiredOperation:job.operation,before:job.before,after:job.after},fetcher,env);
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
