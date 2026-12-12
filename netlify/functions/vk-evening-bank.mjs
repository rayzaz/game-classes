import {getStore} from '@netlify/blobs';
import {timingSafeEqual} from 'node:crypto';
import {json} from './_shared/_auth.mjs';
import {requireBankManager} from './_shared/_bank-permissions.mjs';
import {STARS_STORE,STARS_KEY,viewStarsSnapshot} from './_bank-stars-v2/snapshot.mjs';
import {buildSignedEnvelope,parseGoogleResult} from './_bank-stars-v2/operation-core.mjs';
import {GROUP,STORE,MAP_KEY,postKey,planKey,doneKey,validPostId,validateMapping,publishMapping,mappingFresh,parsePost,candidatesFor,selectable,alreadyInHistory,makePlan,savePlan,payItem} from './_vk-evening/core.mjs';
const opts={type:'json',consistency:'strong'};
const enabled=()=>process.env.SIRA_VK_EVENING_PAYMENTS_ENABLED==='true';
const fail=(error,status=409)=>json({ok:false,error},status);
const getStoreFor=name=>getStore({name,consistency:'strong'});
const read=(store,key)=>store.get(key,opts);
function syncAuthorized(request){const a=Buffer.from(String(process.env.CHARACTER_SYNC_SECRET||'').trim()),b=Buffer.from(String(request.headers.get('x-character-sync-secret')||'').trim());return a.length>=24&&a.length===b.length&&timingSafeEqual(a,b);}
async function bodyOf(request){if(Number(request.headers.get('content-length')||0)>100000)throw Error('Запрос слишком большой');const raw=await request.text();if(Buffer.byteLength(raw)>100000)throw Error('Запрос слишком большой');return JSON.parse(raw);}
async function sendBank(command,banker){
  const endpoint=String(process.env.SIRA_STARS_B3_WEBAPP_URL||'').trim(),secret=String(process.env.SIRA_STARS_B3_SECRET||'').trim();
  let u;try{u=new URL(endpoint);}catch{throw Error('Банк не настроен');}
  if(u.protocol!=='https:'||u.hostname!=='script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)||secret.length<32)throw Error('Банк не настроен');
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(buildSignedEnvelope(command,banker,secret)),redirect:'follow',signal:AbortSignal.timeout(23000)});if(!response.ok)throw Error();return parseGoogleResult(await response.json());}catch{throw Error('Google не подтвердил результат. Повторите эту же выплату, не создавайте ручную операцию.');}
}
export default async function handler(request){
  const store=getStoreFor(STORE);
  // Existing authenticated GAS sync channel. No session or public read access for this branch.
  if(request.method==='POST'&&request.headers.has('x-character-sync-secret')){
    if(!syncAuthorized(request))return fail('Unauthorized',401);
    try{const mapping=validateMapping(await bodyOf(request));return json({ok:true,status:await publishMapping(store,mapping),count:mapping.records.length,linked:mapping.records.filter(r=>r.vkId).length,observedAt:mapping.observedAt});}catch{return fail('Снимок VK не принят',422);}
  }
  if(!['GET','POST'].includes(request.method))return fail('Method not allowed',405);
  let session;try{const auth=await requireBankManager(request);if(auth.error)return auth.error;session=auth.session;}catch{return fail('Авторизация недоступна',503);}
  try{
    const snapshot=await read(getStoreFor(STARS_STORE),STARS_KEY),bank=viewStarsSnapshot(snapshot,session,true);
    if(!bank.available)return fail('Банк временно недоступен',503);
    const accounts=snapshot.accounts,mapping=await read(store,MAP_KEY),fresh=mappingFresh(mapping);
    if(request.method==='GET'){
      const listed=await store.list({prefix:'posts/'});
      const ids=listed.blobs.map(x=>x.key.match(new RegExp(`^posts/${GROUP}_(\\d+)$`))).filter(Boolean).map(x=>Number(x[1])).filter(validPostId).sort((a,b)=>b-a);
      const reports=[];const limit=5;const offset=Number(new URL(request.url).searchParams.get('offset')||0);
      if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail('Некорректная страница',422);
      for(const id of ids.slice(offset,offset+limit)){
        const report=parsePost(await read(store,postKey(id)),id);if(!report.eligible)continue;
        const plan=await read(store,planKey(id));
        const awards=await Promise.all(report.awards.map(async a=>{const item=plan?.items?.find(i=>i.vkId===a.vkId),done=item?await read(store,doneKey(id,a.vkId)):null;return {...a,candidates:fresh?candidatesFor(mapping,accounts,a.vkId):[],characterId:item?.command.characterId||null,paid:!!done};}));
        reports.push({...report,awards,approved:!!plan,canPay:!!plan&&plan.approvedBy===session.sub,historyWarning:!plan&&alreadyInHistory(snapshot,id)});
      }
      return json({ok:true,paymentsEnabled:enabled(),mappingFresh:fresh,mappingObservedAt:mapping?.observedAt||null,mappingVersion:mapping?.version||null,linkedIds:fresh?selectable(mapping,accounts):[],reports,hasMore:offset+limit<ids.length,offset});
    }
    if(!enabled())return fail('Выплаты пока отключены: режим проверки',403);
    const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return fail('Forbidden',403);
    if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return fail('JSON required',415);
    const body=await bodyOf(request);if(!validPostId(body?.postId))return fail('Некорректный пост',422);
    const id=body.postId,report=parsePost(await read(store,postKey(id)),id);
    if(body.action==='approve'){
      if(alreadyInHistory(snapshot,id))return fail('В истории уже есть начисление по этому посту. Проверьте вручную.');
      const plan=makePlan({report,mapping,accounts,body,banker:session.sub});await savePlan(store,plan);return json({ok:true,status:'approved'});
    }
    if(body.action==='pay'){
      const plan=await read(store,planKey(id));if(!plan||plan.reportHash!==report.reportHash)return fail('План отсутствует или не совпадает с постом');
      const item=plan.items?.find(i=>i.vkId===body.vkId);if(!item||!Object.hasOwn(accounts,item.command.characterId))return fail('Счёт не найден');
      await payItem({store,plan,vkId:body.vkId,banker:session.sub,send:sendBank});return json({ok:true,status:'confirmed'});
    }
    return fail('Неизвестное действие',422);
  }catch(error){console.error('SIRA evening bank rejected',error?.message);return fail(String(error?.message||'Вечерние начисления недоступны').slice(0,200));}
}
