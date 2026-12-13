// Isolated V49 pilot. Never selects a character from untrusted item data.
export const LOTTA = 'lotta-farren';
export const PILOT_NAME = 'ТЕСТ V49 — не игровой амулет';
export const PILOT_ID = 'PILOT-V49-LOTTA-01';
export const isPilotEvent = e => /^ТЕСТ V49(?:\s|$)/u.test(String(e?.title||'').trim());
export const isPilotArtifact = i => i?.pilotArtifact === true || i?.name === PILOT_NAME;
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
export async function pilotGas(operation='read',instanceId,fetcher=fetch,env=process.env) {
  if(!['read','equip','unequip'].includes(operation))throw Error('Недопустимая операция');
  if(operation!=='read'&&instanceId!==PILOT_ID)throw Error('Недопустимый экземпляр');
  const url=env.CHARACTER_SERVICE_URL,writeSecret=env.CHARACTER_WRITE_SECRET;
  if(!url||!writeSecret)throw Error('Сервис экипировки не настроен');
  const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',body:JSON.stringify({action:'v49-lotta-equipment',writeSecret,characterId:LOTTA,operation,instanceId})});
  let out;try{out=await r.json();}catch{throw Error('Сервис экипировки вернул некорректный ответ');}
  if(!r.ok||out?.ok!==true||out.characterId!==LOTTA||out.pilot!==true||!Array.isArray(out.items)||!Array.isArray(out.eventItems))throw Error('Сервис экипировки не подтвердил операцию. Обновите состояние и проверьте таблицу.');
  return out;
}
// Check the existing Lotta signups only. No writes in this function.
export async function hasActivePilot(signups,events) {
  const listed=await signups.list({prefix:'signups/'});
  for(const blob of listed.blobs.filter(b=>b.key.endsWith('/'+LOTTA))){
    const signup=await signups.get(blob.key,{type:'json',consistency:'strong'});
    if(signup?.status!=='registered'||!signup.eventKey)continue;
    const event=await events.get(signup.eventKey,{type:'json',consistency:'strong'});
    if(event?.status==='active'&&isPilotEvent(event))return true;
  }
  return false;
}
