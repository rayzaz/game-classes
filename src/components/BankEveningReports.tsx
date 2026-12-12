import React,{useEffect,useState,useCallback,useRef} from 'react';
import './bank-evening-v48.css';
type Account={characterId:string;name:string};
type Award={vkId:string;name:string;amount:number;parts:{reason:string;amount:number}[];candidates:string[];characterId:string|null;paid:boolean};
type Report={postId:number;url:string;postedAt:number;reportHash:string;text:string;ready:boolean;total:number;awards:Award[];unresolved:{line:number;text:string;reason:string}[];approved:boolean;canPay:boolean;historyWarning:boolean};
type Inbox={paymentsEnabled:boolean;mappingFresh:boolean;mappingObservedAt:string|null;mappingVersion:string|null;linkedIds:string[];reports:Report[];hasMore:boolean;offset:number};
const API='/.netlify/functions/vk-evening-bank';
const stars=(n:number)=>`${n.toLocaleString('ru-RU')} ⭐`;
async function call(body?:object,offset=0){const response=await fetch(body?API:`${API}?offset=${offset}`,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok||data.ok!==true)throw Error(data.error||'Вечерние начисления недоступны');return data;}
export default function BankEveningReports({accounts}:{accounts:Account[]}){
  const [data,setData]=useState<Inbox|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0);
  const [choices,setChoices]=useState<Record<string,string>>({}),[checks,setChecks]=useState<Record<number,boolean>>({});
  const [expanded,setExpanded]=useState(true);
  const lock=useRef(false),seq=useRef(0);
  const load=useCallback(async(page=0)=>{const ticket=++seq.current;try{const next=await call(undefined,page) as Inbox;if(ticket!==seq.current)return;setData(next);setOffset(page);setError('');setChecks({});setChoices({});}catch(e){if(ticket===seq.current){setError(e instanceof Error?e.message:String(e));setData(null);}}},[]);
  useEffect(()=>{void load();return()=>{seq.current++;};},[load]);
  useEffect(()=>{if(busy||offset!==0||Object.keys(choices).length||Object.values(checks).some(Boolean))return;const timer=window.setInterval(()=>{if(!lock.current)void load(0);},60_000);return()=>window.clearInterval(timer);},[busy,offset,choices,checks,load]);
  const selected=(r:Report,a:Award)=>a.characterId||choices[`${r.postId}:${a.vkId}`]||(a.candidates.length===1?a.candidates[0]:'');
  const name=(id:string)=>accounts.find(a=>a.characterId===id)?.name||id;
  async function run(r:Report){if(lock.current||!data?.paymentsEnabled)return;lock.current=true;setBusy(true);setError('');let issue='';try{
    if(!r.approved){await call({action:'approve',postId:r.postId,reportHash:r.reportHash,mappingVersion:data.mappingVersion,confirmed:checks[r.postId]===true,selections:r.awards.map(a=>({vkId:a.vkId,characterId:selected(r,a)}))});}
    for(const a of r.awards){if(!a.paid)await call({action:'pay',postId:r.postId,vkId:a.vkId});}
  }catch(e){issue=(e instanceof Error?e.message:String(e))+' Проверьте обновлённый список. Не начисляйте повторно вручную.';}
    finally{await load(offset);if(issue)setError(issue);lock.current=false;setBusy(false);}}
  return <section className="bank48-panel bank48-evening" aria-label="Вечерние начисления">
    <div className="bank48-panel-head bank48-evening-head"><h2>Вечерние начисления</h2><div className="bank48-evening-actions"><button className="star-bank-secondary-button" type="button" disabled={busy} onClick={()=>void load(offset)}>Обновить</button><button className="star-bank-secondary-button" type="button" aria-expanded={expanded} aria-controls="bank48-evening-content" onClick={()=>setExpanded(old=>!old)}>{expanded?'Свернуть':'Развернуть'}</button></div></div>
    {!expanded&&data&&<p className="bank48-evening-meta">{data.reports.length?`Публикаций на странице: ${data.reports.length}`:'Нет публикаций на этой странице'}{!data.paymentsEnabled?' · Режим проверки':''}{!data.mappingFresh?' · Привязки требуют обновления':''}</p>}
    {error&&<p role="alert" className="bank48-result bank48-evening-error">{error}</p>}
    <div id="bank48-evening-content" hidden={!expanded}>
    {!data&&!error&&<p className="bank48-hint">Загрузка публикаций…</p>}
    {data&&<>
      {!data.paymentsEnabled&&<p className="bank48-evening-note">Режим проверки: распознавание работает, начисления отключены.</p>}
      {!data.mappingFresh&&<p className="bank48-evening-note">Привязки ВК отсутствуют или устарели. Требуется обновление из Google Таблицы.</p>}
      {data.mappingFresh&&<p className="bank48-evening-meta">Привязки обновлены: {new Date(data.mappingObservedAt!).toLocaleString('ru-RU')}</p>}
      {!data.reports.length&&<p className="bank48-evening-meta">Нет публикаций со всеми тремя тегами на этой странице.</p>}
      {data.reports.map(r=>{const ids=r.awards.map(a=>selected(r,a)),complete=r.approved&&r.awards.every(a=>a.paid),valid=ids.every(Boolean)&&new Set(ids).size===ids.length;return <article className="bank48-evening-post" key={r.postId}>
        <header><div><a href={r.url} target="_blank" rel="noreferrer">Публикация №{r.postId} ↗</a><small>{new Date(r.postedAt*1000).toLocaleString('ru-RU')}</small></div><strong>{stars(r.total)}</strong></header>
        {!r.ready&&<p className="bank48-evening-note">Требуется ручная проверка текста. Выплаты по этому посту заблокированы.</p>}
        {r.historyWarning&&<p className="bank48-evening-note">В опубликованной истории банка обнаружено начисление по этому посту. Проверьте вручную.</p>}
        <div className="bank48-evening-rows">{r.awards.map(a=>{const available=a.candidates.length?a.candidates:data.linkedIds;const id=selected(r,a);return <div className="bank48-evening-row" key={a.vkId}>
          <div className="bank48-evening-person"><a href={`https://vk.ru/id${a.vkId}`} target="_blank" rel="noreferrer">{a.name}</a><small>{a.parts.map(p=>`${p.amount} — ${p.reason}`).join(' · ')}</small></div>
          <div>{r.approved?<span>{name(a.characterId||'')}</span>:a.candidates.length===1?<span>{name(id)}</span>:<select className="bank48-input" aria-label={`Получатель ${a.name}`} disabled={busy||!data.mappingFresh} value={id} onChange={e=>{setChoices(old=>({...old,[`${r.postId}:${a.vkId}`]:e.target.value}));setChecks(old=>({...old,[r.postId]:false}));}}><option value="">Выберите персонажа</option>{available.map(cid=><option key={cid} value={cid}>{name(cid)}</option>)}</select>}</div>
          <div className="bank48-evening-sum"><strong>{stars(a.amount)}</strong><small>{a.paid?'Начислено':r.approved?'Ожидает выплаты':!id?'Не сопоставлен':'К проверке'}</small></div>
        </div>;})}</div>
        <details><summary>Исходный текст и проверка</summary><pre>{r.text}</pre>{r.unresolved.map((u,i)=><p key={i} className="bank48-evening-note">Строка {u.line}: {u.text}</p>)}</details>
        {complete?<p className="bank48-evening-meta">Все выплаты подтверждены.</p>:r.approved&&!r.canPay?<p className="bank48-evening-note">Продолжить выплату может банкир, который подтвердил этот план.</p>:<>
          {!r.approved&&data.paymentsEnabled&&r.ready&&!r.historyWarning&&<label className="bank48-evening-confirm"><input type="checkbox" disabled={busy} checked={checks[r.postId]===true} onChange={e=>setChecks(old=>({...old,[r.postId]:e.target.checked}))}/> Я проверил получателей и историю Google Таблицы: этот пост ранее не оплачивался.</label>}
          {data.paymentsEnabled&&<button type="button" className="bank48-submit" disabled={busy||!r.ready||r.historyWarning||(!r.approved&&(!valid||!data.mappingFresh||!checks[r.postId]))} onClick={()=>void run(r)}>{busy?'Выполнение…':r.approved?'Продолжить оставшиеся выплаты':'Подтвердить и начислить'}</button>}
        </>}
      </article>;})}
      {(offset>0||data.hasMore)&&<div className="bank48-pagination"><button type="button" className="star-bank-secondary-button" disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-5))}>← Новее</button><button type="button" className="star-bank-secondary-button" disabled={busy||!data.hasMore} onClick={()=>void load(offset+5)}>Старее →</button></div>}
    </>}
    </div>
  </section>;
}
