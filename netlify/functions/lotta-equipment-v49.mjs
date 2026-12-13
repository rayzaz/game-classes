import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {pilotActor,pilotGas,hasActivePilot,PILOT_ID} from './_shared/_lotta-equipment-v49.mjs';
const store=name=>getStore({name,consistency:'strong'});
export default async function(request){
  if(request.method!=='POST')return json({ok:false,error:'Метод не поддерживается'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'Войдите в личный кабинет'},401);
    const body=await request.json();
    if(!pilotActor(session,body?.characterId))return json({ok:false,error:'Экипировка пока доступна только Лотте'},403);
    if(!['read','equip','unequip'].includes(body.operation))return json({ok:false,error:'Недопустимая операция'},400);
    if(body.operation!=='read'&&body.instanceId!==PILOT_ID)return json({ok:false,error:'Недопустимый экземпляр'},400);
    const locked=await hasActivePilot(store('gosmag-event-signups'),store('gosmag-events'));
    if(locked&&body.operation!=='read')return json({ok:false,error:'Тестовый ивент уже начался. Снаряжение зафиксировано.'},409);
    const result=await pilotGas(body.operation,body.instanceId);
    return json({ok:true,items:result.items,locked});
  }catch(e){console.error('lotta-equipment-v49:',e?.message);return json({ok:false,error:e?.message||'Не удалось получить экипировку'},500);}
}
