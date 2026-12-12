import {createHash} from 'node:crypto';
import {parseEveningReport} from './parser.mjs';
import {validateStarCommand} from '../_bank-stars-v2/operation-core.mjs';
export const GROUP=216393016, STORE='sira-vk-evening-inbox-v1', MAP_KEY='mapping/current';
const CID=/^[a-z0-9][a-z0-9_-]{0,99}$/, VK=/^[1-9]\d{0,15}$/;
const hash=v=>createHash('sha256').update(v).digest('hex');
export const postKey=id=>`posts/${GROUP}_${id}`;
export const planKey=id=>`plans/${GROUP}_${id}`;
export const doneKey=(id,vk)=>`done/${GROUP}_${id}/${vk}`;
export const validPostId=id=>Number.isSafeInteger(id)&&id>0;
export function validateMapping(body, now=Date.now()){
  const t=Date.parse(body?.observedAt);
  if(body?.schemaVersion!==1||!Number.isFinite(t)||t>now+120000||t<now-300000||!Array.isArray(body.records)||body.records.length<1||body.records.length>300)throw Error('Некорректный снимок VK');
  const seen=new Set();const records=body.records.map(r=>{
    if(typeof r?.characterId!=='string'||!CID.test(r.characterId)||seen.has(r.characterId))throw Error('Некорректный ID персонажа');seen.add(r.characterId);
    if(['numeric','resolved'].includes(r.status)){
      if(typeof r.vkId!=='string'||!VK.test(r.vkId))throw Error('Некорректный VK ID');
      return {characterId:r.characterId,status:r.status,vkId:r.vkId};
    }
    if(!['missing_link','ambiguous_or_invalid_link','missing_or_ambiguous_character_row','not_found','not_user','invalid_vk_id'].includes(r.status)||r.vkId!=null)throw Error('Неполный снимок VK');
    return {characterId:r.characterId,status:r.status,vkId:null};
  });
  return {schemaVersion:1,observedAt:body.observedAt,records,version:hash(JSON.stringify([body.observedAt,records]))};
}
export function mappingFresh(m,now=Date.now()) {const t=Date.parse(m?.observedAt);return m?.schemaVersion===1&&Array.isArray(m.records)&&typeof m.version==='string'&&Number.isFinite(t)&&t<=now+120000&&now-t<=2*3600000;}
export async function publishMapping(store,m){
  for(let i=0;i<5;i++){
    const old=await store.getWithMetadata(MAP_KEY,{type:'json',consistency:'strong'});
    if(old&&Date.parse(old.data?.observedAt)>=Date.parse(m.observedAt))return 'superseded';
    if(old&&!old.etag)throw Error('Снимок без ETag');
    const w=await store.setJSON(MAP_KEY,m,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
    if(w?.modified===true){const saved=await store.get(MAP_KEY,{type:'json',consistency:'strong'});if(saved?.version===m.version)return 'applied';if(Date.parse(saved?.observedAt)>Date.parse(m.observedAt))return 'superseded';throw Error('Снимок не прочитан после записи');}if(w?.modified!==false)throw Error('Запись снимка не подтверждена');
  }throw Error('Конфликт обновления снимка');
}
export function parsePost(record,id){
  if(!record||record.schemaVersion!==1||record.groupId!==GROUP||record.ownerId!==-GROUP||record.fromId!==-GROUP||record.postId!==id||!validPostId(id)||typeof record.text!=='string')throw Error('Некорректная публикация');
  const report=parseEveningReport(record.text);
  const safe=report.status==='parsed'&&report.awards.length>0&&report.awards.length<=300&&report.awards.every(a=>VK.test(a.vkId)&&Number.isSafeInteger(a.amount)&&a.amount>0&&a.amount<=1e6);
  return {...report,ready:safe,postId:id,postedAt:record.postedAt,url:`https://vk.ru/wall-${GROUP}_${id}`,reportHash:hash(record.text),text:record.text};
}
export function candidatesFor(mapping,accounts,vkId){return (mapping?.records||[]).filter(r=>r.vkId===vkId&&Object.hasOwn(accounts||{},r.characterId)).map(r=>r.characterId);}
export function selectable(mapping,accounts){return (mapping?.records||[]).filter(r=>r.vkId&&Object.hasOwn(accounts||{},r.characterId)).map(r=>r.characterId);}
// Stable UUID v4-shaped request key, scoped to one VK recipient in one immutable report.
export function requestId(postId,vkId){const h=hash(`SIRA:VK:EVENING:v1:${GROUP}:${postId}:${vkId}`);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;}
export function alreadyInHistory(snapshot,postId){const needle=new RegExp(`(?:https?://)?(?:m\\.)?vk\\.(?:ru|com)/wall-${GROUP}_${postId}(?!\\d)`,'i');return (snapshot.history||[]).some(h=>h.kind==='Начисление'&&needle.test(h.reason||''));}
export function makePlan({report,mapping,accounts,body,banker,now=Date.now()}){
  if(!report.ready||!mappingFresh(mapping,now)||body.reportHash!==report.reportHash||body.mappingVersion!==mapping.version||body.confirmed!==true||!Array.isArray(body.selections)||body.selections.length!==report.awards.length)throw Error('Обновите данные и подтвердите проверку истории');
  const choices=new Map(),used=new Set();for(const s of body.selections){if(typeof s?.vkId!=='string'||typeof s?.characterId!=='string'||!VK.test(s.vkId)||!CID.test(s.characterId)||choices.has(s.vkId)||used.has(s.characterId))throw Error('Получатель отсутствует или выбран дважды');choices.set(s.vkId,s.characterId);used.add(s.characterId);}
  const eligible=new Set(selectable(mapping,accounts));
  const items=report.awards.map(a=>{
    const characterId=choices.get(a.vkId), candidates=candidatesFor(mapping,accounts,a.vkId);
    if(!characterId||!eligible.has(characterId)||(candidates.length&&!candidates.includes(characterId)))throw Error('Получатель не совпадает с актуальной привязкой VK');
    const command=validateStarCommand({characterId,action:'credit',amount:a.amount,reason:`Вечерние начисления VK ${a.vkId}`,postUrl:report.url,requestId:requestId(report.postId,a.vkId)});
    return {vkId:a.vkId,name:a.name,command};
  });
  return {schemaVersion:1,postId:report.postId,reportHash:report.reportHash,mappingVersion:mapping.version,approvedBy:banker,approvedAt:new Date(now).toISOString(),items};
}
export async function savePlan(store,plan){
  const w=await store.setJSON(planKey(plan.postId),plan,{onlyIfNew:true});
  if(w?.modified!==true&&w?.modified!==false)throw Error('План не подтверждён');
  const saved=await store.get(planKey(plan.postId),{type:'json',consistency:'strong'});
  if(!saved||saved.reportHash!==plan.reportHash||saved.approvedBy!==plan.approvedBy||JSON.stringify(saved.items)!==JSON.stringify(plan.items))throw Error('План уже зафиксирован другим запросом; обновите список');
  return saved;
}
export async function payItem({store,plan,vkId,banker,send}){
  if(plan?.schemaVersion!==1||!validPostId(plan.postId)||!Array.isArray(plan.items))throw Error('Сначала подтвердите план');
  const item=plan.items.find(x=>x.vkId===vkId);if(!item)throw Error('Получатель не найден');
  const key=doneKey(plan.postId,vkId),cmd=validateStarCommand(item.command);
  if(cmd.requestId!==requestId(plan.postId,vkId)||cmd.action!=='credit'||cmd.postUrl!==`https://vk.ru/wall-${GROUP}_${plan.postId}`)throw Error('Некорректный план');
  const expectedTx='tx_'+cmd.requestId.replace(/-/g,'');
  const existing=await store.get(key,{type:'json',consistency:'strong'});
  if(existing){if(existing.transactionId!==expectedTx)throw Error('Некорректное подтверждение');return existing;}
  // B3 requires same banker on every retry. Never regenerate key or substitute identity.
  if(plan.approvedBy!==banker)throw Error('Повтор должен выполнить банкир, подтвердивший план');
  const result=await send(cmd,banker);
  if(result.transactionId!==expectedTx||!['applied','duplicate'].includes(result.status))throw Error('Google не подтвердил операцию');
  const done={transactionId:expectedTx,confirmedAt:new Date().toISOString()};
  const w=await store.setJSON(key,done,{onlyIfNew:true});
  if(w?.modified!==true&&w?.modified!==false)throw Error('Подтверждение не сохранено; повторите тот же план');
  const saved=await store.get(key,{type:'json',consistency:'strong'});
  if(saved?.transactionId!==expectedTx)throw Error('Подтверждение не прочитано; повторите тот же план');
  return saved;
}
