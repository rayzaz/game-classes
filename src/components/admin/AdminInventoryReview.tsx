import React, {useEffect, useRef, useState} from 'react';

type Owner = {owner:string; issues:string[]};
type Row = {cell:string;area:string;raw:string;quantity:number|null;identity:string;catalogId:string|null;candidates:string[];proposedText:string|null;reasons:string[]};
type Report = {summary:{owner:string;status:string;sourceRevision:string;entries:number;cleanRows:number;cleanUnits:number|null;freeStorage:number;blockers:string[]}; rows:Row[]};
const labels:Record<string,string>={CANDIDATE_EMPTY:'Пустой инвентарь — кандидат',CANDIDATE_STACKS:'Однозначные записи — кандидат',REVIEW_REQUIRED:'Требуется разбор',EXACT:'Точное совпадение',ALIAS_CANDIDATE:'Предлагаемое название',AMBIGUOUS:'Неоднозначно',UNMATCHED:'Не найдено в каталоге',INVALID:'Нужна проверка',MANAGED:'Служебная запись'};
const reasons:Record<string,string>={ALIAS_REVIEW:'Название',CATALOG_REVIEW:'Каталог',STAR_IDENTITY_REVIEW:'Звёздные камни',DUPLICATE_OR_OVERLAP_REVIEW:'Повтор / пересечение',EQUIPMENT_OWNERSHIP_REVIEW:'Экипировка',NONSTANDARD_ROW:'Структура строки',ROW_SAFETY_REVIEW:'Безопасность строки',NON_PLAIN_VALUE:'Нестандартное значение',NOTE_REVIEW:'Заметка'};
async function read(owner:string,signal:AbortSignal){
 const r=await fetch('/.netlify/functions/admin-inventory-review-v495c4',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'content-type':'application/json','x-sira-read':'V495C4'},body:JSON.stringify({owner})});
 const x=await r.json();if(!r.ok||x.ok!==true||x.readOnly!==true||x.migrationAuthorized!==false)throw Error(typeof x.error==='string'?x.error:'READ_FAILED');return x;
}
export default function AdminInventoryReview(){
 const [owners,setOwners]=useState<Owner[]>([]),[owner,setOwner]=useState(''),[report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[onlyReview,setOnlyReview]=useState(false),[query,setQuery]=useState('');
 const active=useRef<AbortController|null>(null);
 async function load(id:string){
  active.current?.abort();const c=new AbortController();active.current=c;setBusy(true);setError('');setReport(null);
  try{const x=await read(id,c.signal);if(c.signal.aborted)return;if(id===''){setOwners(x.owners);setOwner('');}else setReport(x);}catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'READ_FAILED');}finally{if(!c.signal.aborted)setBusy(false);}
 }
 useEffect(()=>{void load('');return()=>active.current?.abort();},[]);
 const shown=report?.rows.filter(r=>(!onlyReview||r.reasons.length>0)&&(!query||[r.raw,r.proposedText,r.catalogId,r.cell,...r.candidates].join(' ').toLowerCase().includes(query.toLowerCase())))||[];
 return <section className="admin-panel" style={{display:'grid',gap:16}}>
  <div><h2>Инвентари персонажей</h2><p>Просмотр актуальных таблиц и кандидатов на перенос. Только чтение. Лотта остаётся в действующем пилоте. Зелья и ценные бумаги не включены.</p></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
   <label>Персонаж <select value={owner} onChange={e=>{setOwner(e.target.value);setQuery('');if(e.target.value)void load(e.target.value);else{active.current?.abort();setReport(null);setBusy(false);}}}><option value="">Выбрать персонажа</option>{owners.map((o,i)=><option key={o.owner+':'+i} value={o.owner} disabled={o.issues.length>0||!o.owner}>{o.owner||'Нет ID'}{o.issues.length?' — реестр заблокирован':''}</option>)}</select></label>
   <button type="button" className="admin-sidebar-button" disabled={busy||!owner} onClick={()=>void load(owner)}>Обновить инвентарь</button>
   <button type="button" className="admin-sidebar-button" disabled={busy} onClick={()=>{setOwner('');void load('');}}>Обновить реестр</button>
  </div>
  {busy&&<p role="status">Чтение Google Таблицы…</p>}{error&&<p role="alert">Не удалось получить данные: {error}. Это не означает пустой инвентарь.</p>}
  {report&&<><div><h3>{report.summary.owner} — {labels[report.summary.status]||report.summary.status}</h3><p>Записей: {report.summary.entries} · Без замечаний: {report.summary.cleanRows} · Свободных строк: {report.summary.freeStorage}</p><p>Количество в однозначных строках: {report.summary.cleanUnits??'не определено'}. Это не утверждённое владение.</p>{report.summary.blockers.length>0&&<p>Причины: {report.summary.blockers.map(x=>reasons[x]||x).join(' · ')}</p>}<small>Ревизия: {report.summary.sourceRevision}</small></div>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><input aria-label="Поиск по инвентарю" placeholder="Название, ID, ячейка" value={query} onChange={e=>setQuery(e.target.value)}/><label><input type="checkbox" checked={onlyReview} onChange={e=>setOnlyReview(e.target.checked)}/> Только проблемные строки</label><span>Показано: {shown.length}</span></div>
  <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr>{['Ячейка','Исходная запись','Количество*','Каталог / предложение','Проверка'].map(x=><th key={x} style={{padding:8,borderBottom:'1px solid currentColor'}}>{x}</th>)}</tr></thead><tbody>{shown.map(r=><tr key={r.cell}>{[r.cell+' · '+r.area,r.raw,r.quantity??'?',(r.proposedText||r.catalogId||r.candidates.join(' / ')||'—'),[labels[r.identity]||r.identity,...r.reasons.map(x=>reasons[x]||x)].join(' · ')].map((x,i)=><td key={i} style={{padding:8,verticalAlign:'top',borderBottom:'1px solid rgba(128,128,128,.25)',whiteSpace:i===1?'pre-wrap':'normal'}}>{x}</td>)}</tr>)}</tbody></table></div>
  <small>* Распознанное количество, не основание для выдачи или списания. Исходные строки не изменяются.</small></>}
 </section>;
}
