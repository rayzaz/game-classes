import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {readPilotCache,mutatePilotCache,runPilotSync} from './_shared/_pilot-equipment-cache-v49.mjs';
import {pilotActor,hasActivePilot,isPilotInstance,isPilotArtifact,publicPilotItems} from './_shared/_lotta-equipment-v49.mjs';
const store=name=>getStore({name,consistency:'strong'});
const checkLocked=()=>hasActivePilot(store('gosmag-event-signups'),store('gosmag-events'));
const publicEventItems=items=>items.filter(i=>isPilotArtifact(i)&&i.group==='equipment').map(i=>({id:i.id,name:i.name,group:i.group,category:i.category,areaKey:i.areaKey,displayName:i.displayName||i.name,availableQuantity:1,selectedQuantity:1,pilotArtifact:true}));
function kick(context){if(typeof context?.waitUntil==='function')context.waitUntil(runPilotSync().catch(e=>console.warn('V494 sync background failed',e?.message)));}
export default async function(request,context){
  if(request.method!=='POST')return json({ok:false,error:'Метод не поддерживается'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'Войдите в личный кабинет'},401);
    const body=await request.json();
    if(!pilotActor(session,body?.characterId))return json({ok:false,error:'Экипировка пока доступна только Лотте'},403);
    if(!['read','equip','unequip'].includes(body.operation))return json({ok:false,error:'Недопустимая операция'},400);
    if(body.operation!=='read'&&!isPilotInstance(body.instanceId))return json({ok:false,error:'Недопустимый экземпляр'},400);
    if(body.operation==='read'){
      const [locked,result]=await Promise.all([checkLocked(),readPilotCache({fresh:body.fresh===true})]);
      if(body.fresh===true&&result.sync?.pending)kick(context);
      return json({ok:true,items:publicPilotItems(result.items),eventItems:publicEventItems(result.eventItems),locked,sync:result.sync});
    }
    // Recheck after obtaining the shared marker, not before waiting for it.
    const started=Date.now();let lockCheckMs=0;
    const result=await mutatePilotCache(body.operation,body.instanceId,{assertUnlocked:async()=>{
      const t=Date.now(),locked=await checkLocked();lockCheckMs=Date.now()-t;
      if(locked){const e=Error('Тестовый ивент уже начался. Снаряжение зафиксировано.');e.code='PILOT_LOCKED';throw e;}
    }});
    console.info('V494 EQUIPMENT NETLIFY '+JSON.stringify({operation:body.operation,lockCheckMs,totalMs:Date.now()-started}));
    kick(context);
    return json({ok:true,items:publicPilotItems(result.items),eventItems:publicEventItems(result.eventItems),locked:false,sync:result.sync});
  }catch(e){console.error('lotta-equipment-v49:',e?.message);return json({ok:false,error:e?.message||'Не удалось получить экипировку'},['PILOT_BUSY','PILOT_LOCKED','PILOT_SYNC','PILOT_INVALID'].includes(e?.code)?409:500);}
}
