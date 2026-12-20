import React,{useEffect,useMemo,useRef,useState} from 'react';
import type {AdminCharacterSummary} from './AdminCharacters';
import {ArtifactDescription,artifactAdminName,artifactAdminText,loadArtifactCatalog,type ArtifactSummary} from '../player/ArtifactCatalogV492';
import type {C9View} from '../player/ManagedStockC9';
import {type Owner,type Report,type InventoryRow,type Decision,norm,suggestions,makeDecision,parseDrafts,decisionKey,readQueue} from './inventory-review-model';
import {type OwnerSnapshot,type Filters,type Journal,oldRows,canRebind,rebindBlockReason,rowState,summarize,matchesFilter,sameRow,sameDecision,saveDirect,transferReadback} from './artifact-workspace-c107';
import {type BatchEntry,type BatchKind,type BatchState,MAX_BATCH,emptyBatch,parseBatch,stageBatch,removeBatch,runBatch,bulkCandidates,bulkStage,promoteCatalogEntries} from './artifact-batch-c108';
import LottaStockAdminC8 from './LottaStockAdminC8';
import BulkConnectC9 from './BulkConnectC9';
import LegacyConnectC10 from './LegacyConnectC10';
import './admin-inventory-review.css';
import AdminArtifactImages from './AdminArtifactImages';
import './admin-artifacts-c106.css';

type Mode='grant'|'spend'|'equip'|'unequip'|'rebind';
type Op={id:string;type:Mode;catalogId:string;quantity:number;sourceCell?:string;sourceRaw?:string;sourceRevision?:string};
type Pending={op:Op;label:string;before:number|null;beforeEquipped:number|null;accepted:boolean};
type Job={phase:'working'|'queued'|'done'|'error';title:string;description:string};
const titles:Record<Mode,string>={grant:'Выдать',spend:'Списать',equip:'Надеть',unequip:'Снять',rebind:'Привязать'};
const labels={all:'Все персонажи',unresolved:'Требуют решения',matched:'Связь без переноса',individual:'Индивидуальные',clean:'Без старых записей',unchecked:'Не проверены / ошибки'} as const;
const reasons:Record<string,string>={C111_UNEXPECTED_IMPORT:'Подключение остановлено: план содержал незапрошенные предметы. Ничего нового не перенесено.',C111_PLAN_CHANGED:'Таблица изменилась при подготовке. Продолжи тот же пакет.',C111_CONNECTION_UNCONFIRMED:'Подключение пока не подтверждено. Продолжи пакет.',BATCH_READBACK_UNCONFIRMED:'Запись принята, но повторное чтение таблицы ещё не подтвердило перенос. Продолжи тот же пакет.',C9_LOCK_BUSY:'Google Таблица занята. Повтори тот же запрос.',C9_CLIENT_TIMEOUT:'Ответ не получен. Не создавай повторную выдачу: проверь сохранённый запрос.',REQUEST_TIMEOUT:'Сервер не ответил вовремя. Результат не подтверждён.',C9_PENDING:'Есть неподтверждённая операция.',C9_CATALOG_LIMIT:'Достигнут лимит количества предмета.',C9_INSUFFICIENT_AVAILABLE:'Недостаточно свободных предметов.',C9_NO_EQUIPMENT_SLOT:'Не найден свободный подходящий слот.',C9_NOT_EQUIPPED:'Предмет не надет.',C10_LEGACY_ID_REVIEW:'У этого номера осталась старая запись. Разбери её.',C106_SOURCE_CHANGED:'Исходная запись изменилась. Обнови данные и повтори выбор.',C106_SPECIAL_ROW:'Особая отметка, повтор, заметка или сложная ячейка. Google Таблица не изменена.',C106_EQUIPMENT_REVIEW:'Есть связь со старой экипировкой. Автоматический перенос не выполнен.',C106_LEGACY_REQUIRED:'Перенос доступен для подключённого смешанного инвентаря.',C106_ALREADY_MANAGED:'Строка уже находится в новом инвентаре.',C106_INVALID_REBIND:'Неверные данные исходной строки.',C106_REBIND_COLLISION:'Конфликт ячеек. Обнови данные.',C9_ROW_UNSAFE:'Структура или права ячейки не разрешают запись.',C9_NOT_ACTIVATED:'Инвентарь ещё не подключён.',C9_RESERVE_CLEANUP:'Достигнут резерв журнала операций.',C9_JOURNAL_FULL:'Журнал заполнен.',C9_REVIEW_REQUIRED:'Нужно разобрать старое имущество.',C9_INVALID_OP:'Некорректная операция.',STALE_REVIEW_VERSION:'Версия журнала изменилась. Запись не подтверждена.',REVIEW_ROW_CONFLICT:'Решение по этой же строке изменилось во время запроса. Обнови данные и выбери снова.',REVIEW_SAVE_UNCONFIRMED:'Сервер не подтвердил запись решения. Предмет не переносился. Обнови данные и повтори.',SOURCE_CHANGED:'Таблица изменилась. Обновляем записи; повтори действие.',SOURCE_ROW_CHANGED:'Старая строка изменилась. Обнови данные.',C10_PLAN_CHANGED:'План изменился. Получаем новый список перед переносом.',C9_CAS_OR_WRITE_UNCONFIRMED:'Сервер не подтвердил очередь. Повторить можно только сохранённый запрос.'};
const batchMessage=(code:string)=>code.startsWith('BATCH_ROW_CHANGED ')?'Исходная строка '+code.split(' ')[1]+' изменилась. Удали её из пакета и выбери заново.':code.startsWith('BATCH_ROW_UNSAFE ')?'Строка '+code.split(' ')[1]+' не подходит для автоматического переноса. Удали из пакета либо сохрани соответствие.':code.startsWith('BATCH_CATALOG_CHANGED ')?'Не найден выбранный ID для '+code.split(' ')[1]+'. Выбери снова.':({'BATCH_STOCK_NOT_READY':'Очередь таблицы ещё занята или инвентарь не подключён. Продолжи после подтверждения.','BATCH_WAITING_CONFIRMATION':'Таблица ещё не подтвердила запрос. Сохранён тот же ID, повторный перенос не создаётся.','BATCH_JOURNAL_CONFLICT':'Решение по одной из выбранных строк изменилось. Проверь пакет.','BATCH_LIMIT':'В одном пакете максимум '+MAX_BATCH+' строк.','BATCH_PENDING':'Сначала проверь результат отправленного запроса.','BATCH_ALREADY_DONE':'Эта строка уже подтверждена в текущем пакете.','BATCH_INVALID_STORAGE':'Не удалось прочитать сохранённый пакет. Не повторяй операции до проверки.','BATCH_INVALID_ROW':'Строка пакета некорректна.'} as Record<string,string>)[code]||explain(code);
const knownRejected=new Set(['C9_LOCK_BUSY','C9_CATALOG_LIMIT','C9_INSUFFICIENT_AVAILABLE','C9_NO_EQUIPMENT_SLOT','C9_NOT_EQUIPPED','C10_LEGACY_ID_REVIEW','C106_SOURCE_CHANGED','C106_SPECIAL_ROW','C106_EQUIPMENT_REVIEW','C106_LEGACY_REQUIRED','C106_ALREADY_MANAGED','C106_INVALID_REBIND','C106_REBIND_COLLISION','C9_ROW_UNSAFE','C9_NOT_ACTIVATED','C9_RESERVE_CLEANUP','C9_JOURNAL_FULL','C9_REVIEW_REQUIRED','C9_INVALID_OP','ADMIN_REQUIRED']);
const err=(e:unknown)=>e instanceof Error?e.message:String(e);
const explain=(code:string)=>reasons[code]||('Не подтверждено: '+code);
const validQty=(v:string|number)=>Number.isSafeInteger(Number(v))&&Number(v)>=1&&Number(v)<=10000;
async function post(path:string,header:string,kind:string,body:object,signal?:AbortSignal,timeout=35000){
 const c=new AbortController(),abort=()=>c.abort(),timer=window.setTimeout(abort,timeout);
 if(signal?.aborted)c.abort();else signal?.addEventListener('abort',abort,{once:true});
 try{const r=await fetch('/.netlify/functions/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',signal:c.signal,headers:{'content-type':'application/json',[header]:kind},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d?.ok!==true)throw Error(d?.error||'REQUEST_FAILED');return d;}
 catch(e){if(c.signal.aborted)throw Error('REQUEST_TIMEOUT');throw e;}
 finally{window.clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function readReport(owner:string,signal:AbortSignal){const d=await post('admin-inventory-review-v495c4','x-sira-read','V495C4',{owner},signal);if(d.readOnly!==true||d.migrationAuthorized!==false||d.writeReadiness!=='NOT_VERIFIED')throw Error('INVALID_REPORT');if(owner&&(!d.summary||d.summary.owner!==owner||!Array.isArray(d.rows)||d.summary.entries!==d.rows.length))throw Error('INVALID_REPORT');if(!owner&&!Array.isArray(d.owners))throw Error('INVALID_REGISTRY');return d;}
async function journal(owner:string,body:object,signal?:AbortSignal):Promise<Journal>{
 const d=await post('admin-inventory-decisions-v495c6','x-sira-review','V495C6',{owner,...body},signal);
 if(d.owner!==owner||d.playerSheetWrites!==0||d.bankWrites!==0||d.migrationAuthorized!==false||!Number.isSafeInteger(d.version)||d.version<0)throw Error('INVALID_REVIEW_RESPONSE');
 const decisions=Object.values(parseDrafts(d.decisions));if(decisions.some(x=>x.owner!==owner))throw Error('INVALID_REVIEW_RESPONSE');return {owner,version:d.version,decisions};
}
const byCell=(ds:Decision[])=>Object.fromEntries(ds.map(d=>[d.cell,d]));
function validateStock(owner:string,d:any):C9View{if(d.owner!==owner||typeof d.active!=='boolean'||(d.active?(!d.stock||d.stock.eventEffectsEnabled!==false||!Array.isArray(d.stock.items)||!d.sync):d.stock!==null||d.sync!==null))throw Error('INVALID_STOCK');return d;}
async function stock(owner:string,body:object,onAttempt:(n:number)=>void=()=>{},signal?:AbortSignal):Promise<C9View>{for(let i=1;i<=3;i++){onAttempt(i);try{return validateStock(owner,await post('artifact-stock-v495c9','x-sira-stock','V495C9',{owner,...body},signal));}catch(e){if(err(e)==='REQUEST_TIMEOUT')throw Error('C9_CLIENT_TIMEOUT');if(err(e)!=='C9_LOCK_BUSY'||i===3||signal?.aborted)throw e;}await new Promise<void>(r=>window.setTimeout(r,1500*i));}throw Error('C9_LOCK_BUSY');}
async function connectOnly(owner:string,onAttempt:(n:number)=>void):Promise<C9View>{
 async function invoke(body:object){for(let i=1;i<=3;i++){onAttempt(i);try{return await post('admin-inventory-connect-v111','x-sira-connect','V111',{owner,...body},undefined,45000);}catch(e){if(err(e)!=='C9_LOCK_BUSY'||i===3)throw e;await new Promise<void>(r=>window.setTimeout(r,1500*i));}}throw Error('C9_LOCK_BUSY');}
 const p=await invoke({action:'prepare'});
 if(p.owner!==owner||typeof p.active!=='boolean')throw Error('C111_PLAN_INVALID');
 if(p.active)return validateStock(owner,p.view);
 if(!/^[a-f0-9]{64}$/.test(p.planHash)||(!p.recovery&&p.selectedCount!==0))throw Error('C111_UNEXPECTED_IMPORT');
 return validateStock(owner,await invoke({action:'apply',planHash:p.planHash}));
}
async function loadSnapshot(owner:string,signal:AbortSignal):Promise<OwnerSnapshot>{
 const [report,decisions,view]=await Promise.all([readReport(owner,signal),journal(owner,{action:'read'},signal),stock(owner,{action:'read'},()=>{},signal)]);
 return {report,decisions:byCell(decisions.decisions),stock:view};
}
function Progress({job,attempt=0}:{job:Job|null;attempt?:number}){if(!job)return null;return <div className={'c106-status c106-'+job.phase} role={job.phase==='error'?'alert':'status'} aria-live="polite"><div className="sirair-line"><strong>{job.title}</strong><small>{job.phase==='working'?'Выполняется':job.phase==='queued'?'Ожидает таблицу':job.phase==='done'?'Готово':'Не подтверждено'}</small></div>{job.phase==='working'||job.phase==='queued'?<progress aria-label={job.title}/>:<progress aria-label={job.title} max={1} value={1}/>}<p>{job.description}{attempt>1&&job.phase==='working'? ` · попытка ${attempt}/3`:''}</p></div>}
function CatalogSelect({items,value,onChange,disabled=false,placeholder='Название или ART-ID'}:{items:ArtifactSummary[];value:string;onChange:(id:string)=>void;disabled?:boolean;placeholder?:string}){
 const [q,setQ]=useState(''),[open,setOpen]=useState(false);const a=items.find(x=>x.id===value),shown=items.filter(x=>norm(x.id+' '+x.name+' '+x.category+' '+x.rarity).includes(norm(q))).slice(0,20);
 return <div className="c107-select" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false);}}>
 <input aria-label="Артефакт из каталога" role="combobox" aria-expanded={open} autoComplete="off" disabled={disabled} placeholder={placeholder} value={open?q:(a?artifactAdminName(a.name,a.id):q)} onFocus={()=>{setQ('');setOpen(true);}} onChange={e=>{setQ(e.target.value);onChange('');setOpen(true);}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}/>
 {open&&<div className="c107-options">{shown.length?shown.map(x=><button type="button" key={x.id} aria-pressed={x.id===value} disabled={disabled} onClick={()=>{onChange(x.id);setQ('');setOpen(false);}}>{artifactAdminName(x.name,x.id)}<small>{x.rarity} · {x.category}</small></button>):<small>Ничего не найдено</small>}</div>}</div>;
}
function LegacyRow({row,report,decision,draft,items,ready,active,busy,disabled,onBind,onDecision,onDescribe,batchMode,staged,onRemove}:{row:InventoryRow;report:Report;decision?:Decision;draft?:Decision;items:ArtifactSummary[];ready:boolean;active:boolean;busy:boolean;disabled:boolean;onBind:(row:InventoryRow,id:string)=>void;onDecision:(row:InventoryRow,kind:'catalog'|'legacy',id?:string)=>void;onDescribe:(id:string)=>void;batchMode:boolean;staged?:BatchEntry;onRemove:()=>void}){
 const hints=suggestions(report.summary.owner,row),state=rowState(decision,report,row),matchDraft=draft&&sameRow(draft,report,row)?draft:undefined;
 const initial=staged?.catalogId|| (matchDraft?.kind==='catalog'?matchDraft.catalogId||'':decision?.kind==='catalog'&&sameRow(decision,report,row)?decision.catalogId||'':hints.ids.length===1?hints.ids[0]:'');
 const [chosen,setChosen]=useState(initial);
 useEffect(()=>{setChosen(initial);},[initial,row.cell,row.raw]);
 const selected=items.find(a=>a.id===chosen),can=canRebind(row),direct=can,hasUnsaved=!!matchDraft&&!sameDecision(matchDraft,decision);
 const choose=(id:string)=>{setChosen(id);if(!batchMode)return;if(!id){if(staged)onRemove();return;}if(direct)onBind(row,id);else onDecision(row,'catalog',id);};
 const checked=!!staged;
 const toggleCatalog=()=>{if(checked)onRemove();else if(selected){if(direct)onBind(row,chosen);else onDecision(row,'catalog',chosen);}};
 return <article className={'c107-row c107-row-'+state+(staged?' c108-selected':'')}>
  <div className="c107-row-title">{batchMode&&<label className="c1082-check"><input type="checkbox" checked={checked} disabled={busy||disabled||!checked&&(!selected||direct&&!ready)} onChange={toggleCatalog}/><span>{checked?'Выбран':'Выбрать'}</span></label>}<div><strong>{artifactAdminText(row.raw)}</strong><small>{row.cell} · {row.area==='storage.amulets'?'Хранилище':'Экипировка'} · {row.quantity??'?'} шт.</small></div><span className={'c107-state '+state}>{state==='individual'?'Индивидуальный':state==='matched'?'Связь сохранена':'Нужно решить'}</span></div>
  {staged&&<div className="c108-row-choice"><strong>{staged.kind==='legacy'?'В пакете: индивидуальный':staged.kind==='catalog'?'В пакете: сохранить связь с '+staged.catalogId:'В пакете: перенести в '+staged.catalogId}</strong><button type="button" disabled={busy||disabled} onClick={onRemove}>Убрать</button></div>}
  {hasUnsaved&&<small>Есть прежний черновик. Он не менял имущество.</small>}
  {hints.note&&<small>{hints.note}</small>}
  {!can&&<small className="c107-warn">Перенос недоступен: {rebindBlockReason(row)} Можно сохранить связь или оставить индивидуальным.</small>}{can&&row.reasons.includes('DUPLICATE_OR_OVERLAP_REVIEW')&&<small>Есть совпадающие записи. При выборе одного артефакта количества будут объединены без выдачи дополнительных предметов.</small>}
  {state==='individual'&&<small>Остаётся в прежнем виде и количестве.</small>}{state==='matched'&&!active&&decision?.revision!==report.summary.sourceRevision&&<small>Связь сохранена. При переносе будет заново проверено содержимое ячейки.</small>}
  {hints.ids.length>1&&<div className="sirair-choice" aria-label="Возможные соответствия">{hints.ids.map(id=>{const a=items.find(x=>x.id===id);return a?<button type="button" key={id} disabled={disabled||busy||direct&&!ready} aria-pressed={chosen===id} onClick={()=>choose(id)}>{artifactAdminName(a.name,a.id)}</button>:null;})}</div>}
  <div className="c107-row-actions"><CatalogSelect items={items} value={chosen} onChange={choose} disabled={disabled||busy||(batchMode&&direct&&!ready)}/>{selected&&<button type="button" className="c107-info" onClick={()=>onDescribe(chosen)}>Описание</button>}
  {<button type="button" className="sirair-primary" disabled={busy||disabled||!selected||(direct&&!ready)||batchMode&&staged?.catalogId===chosen&&staged?.kind===(direct?'rebind':'catalog')} onClick={()=>direct?onBind(row,chosen):onDecision(row,'catalog',chosen)}>{batchMode?(staged?.catalogId===chosen&&staged?.kind===(direct?'rebind':'catalog')?'Уже в пакете':direct?'Добавить к переносу':'Добавить решение'):direct?'Перенести в таблицу':'Сохранить связь'}</button>}
  <button type="button" disabled={busy||disabled||state==='individual'&&!batchMode} onClick={()=>onDecision(row,'legacy')}>{batchMode?(staged?.kind==='legacy'?'Индивидуальный ✓':'Оставить индивидуальным'):'Оставить индивидуальным'}</button></div>
  {direct&&selected&&<small>{batchMode?(staged?.kind==='rebind'?'Будет перенесено':'Можно перенести'):'Перенос'} {row.quantity} шт. в {artifactAdminName(selected.name,selected.id)}. Дополнительные предметы не выдаются.</small>}
  {!active&&direct&&selected&&<small>При сохранении подключим инвентарь и перенесём только выбранное.</small>}{can&&!selected&&<small>Выбери предмет каталога, чтобы перенести исходное количество.</small>}{!can&&selected&&<small>Будет сохранено соответствие; физический перенос этой строки недоступен.</small>}
 </article>;
}
function ManagedRow({item,ready,busy,onAction,onDescribe}:{item:NonNullable<C9View['stock']>['items'][number];ready:boolean;busy:boolean;onAction:(m:Mode,id:string,q:number)=>void;onDescribe:(id:string)=>void}){
 const [qty,setQty]=useState('1'),n=Number(qty),free=item.confirmedQuantity-item.confirmedEquipped;
 return <article className="c107-row"><div className="c107-row-title"><div><strong>{artifactAdminName(item.name,item.catalogId)}</strong><small>{item.cell} · {item.confirmedQuantity} шт. · надето {item.confirmedEquipped}</small></div><button type="button" onClick={()=>onDescribe(item.catalogId)}>Описание</button></div><div className="c107-row-actions"><label>Количество<input type="number" min="1" max="10000" value={qty} disabled={busy} onChange={e=>setQty(e.target.value)}/></label><button type="button" disabled={!ready||!validQty(qty)} onClick={()=>onAction('grant',item.catalogId,n)}>Добавить</button><button type="button" disabled={!ready||!validQty(qty)||n>free} onClick={()=>onAction('spend',item.catalogId,n)}>Списать</button>{item.slotKey&&<><button type="button" disabled={!ready||free<1} onClick={()=>onAction('equip',item.catalogId,1)}>Надеть</button><button type="button" disabled={!ready||!item.confirmedEquipped} onClick={()=>onAction('unequip',item.catalogId,1)}>Снять</button></>}</div></article>;
}
function BatchPanel({batch,busy,disabled,onSave,onRemove,onClear,onClose,nameOf}:{batch:BatchState;busy:boolean;disabled:boolean;onSave:()=>void;onRemove:(cell:string)=>void;onClear:()=>void;onClose:()=>void;nameOf:(id:string)=>string}){
 const n=batch.entries.length,done=batch.done.length,total=n+done,transfers=batch.entries.filter(x=>x.kind==='rebind').length;
 return <div className="c108-batch" aria-label="Пакет изменений"><div className="sirair-line"><div><strong>Массовая обработка · {n} выбрано</strong><small>{n?transfers+' переносов · '+(n-transfers)+' решений без переноса':'Выбери предметы для переноса. Затем нажми «Перенести в таблицу».'}</small></div><div className="sirair-choice"><button type="button" className="sirair-primary" disabled={busy||disabled||!n} onClick={onSave}>{busy?'Сохранение…':batch.flight||batch.started?'Продолжить ('+n+')':(transfers?'Перенести в таблицу (':'Сохранить решения (')+n+')'}</button>{!n&&!busy&&<button type="button" onClick={onClose}>По одному</button>}{!!n&&!busy&&!batch.flight&&<button type="button" onClick={onClear}>{done?'Очистить остаток':'Очистить'}</button>}</div></div>
 {batch.started&&total>0&&<div className="c108-progress" role="status"><progress max={total} value={done} aria-label="Подтверждённые строки пакета"/><small>Подтверждено {done}/{total}. Осталось {n}.</small></div>}
 {batch.flight&&!busy&&<small className="c107-warn">Есть отправленный запрос без подтверждения. Продолжение проверит его, а не создаст новый.</small>}
 {n>0&&<details><summary>Выбранные предметы ({n})</summary><div className="c108-batch-list">{batch.entries.map(e=><div className="c108-batch-entry" key={e.cell}><span><strong>{artifactAdminText(e.raw)}</strong><small>{e.cell} · {e.kind==='legacy'?'Оставить индивидуальным':(e.kind==='rebind'?'Перенести → ':'Связь → ')+nameOf(e.catalogId||'')}</small></span><button type="button" disabled={busy||!!batch.flight} onClick={()=>onRemove(e.cell)}>Убрать</button></div>)}</div></details>}
 </div>;
}
function OwnerDesk({owner,name,items,snapshot,refresh,onUpdate,onBusy,draftScope}:{owner:string;name:string;items:ArtifactSummary[];snapshot?:OwnerSnapshot;refresh:()=>Promise<void>;onUpdate:(p:Partial<OwnerSnapshot>)=>void;onBusy:(busy:boolean)=>void;draftScope:string}){
 const [busy,setBusy]=useState(false),[job,setJob]=useState<Job|null>(null),[attempt,setAttempt]=useState(0),[pending,setPending]=useState<Pending|null>(null),[view,setView]=useState<C9View|null>(snapshot?.stock||null),[tab,setTab]=useState<'legacy'|'stock'|'grant'>(snapshot?.report&&oldRows(snapshot.report,snapshot.stock).length===0?'stock':'legacy'),[rowFilter,setRowFilter]=useState<'all'|'unresolved'|'matched'|'individual'>('unresolved'),[q,setQ]=useState(''),[chosen,setChosen]=useState(''),[qty,setQty]=useState('1'),[detail,setDetail]=useState(''),[drafts,setDrafts]=useState<Record<string,Decision>>({});
 const [batchMode,setBatchMode]=useState(true),[batch,setBatch]=useState<BatchState>(()=>emptyBatch(owner)),[batchLoaded,setBatchLoaded]=useState(false),[batchCorrupt,setBatchCorrupt]=useState(false);
 const batchKey='sira-c108-batch:'+owner+':'+(draftScope||'admin'),batchRef=useRef<BatchState>(batch);
 const locked=useRef(false),alive=useRef(true),pendingRef=useRef<Pending|null>(null),viewRef=useRef<C9View|null>(view),key='sira-c106-pending:'+owner,oldKey='sira-c9-request:'+owner+':admin';
 const report=snapshot?.report,decisions=snapshot?.decisions||{},old=oldRows(report,view||undefined),held=view?.stock?.items||[],active=!!view?.active,baseReady=!!view?.active&&!busy&&!pending&&view.sync?.status==='synced'&&!view.sync.pending&&!!view.stock&&view.stock.operations<view.stock.limit;
 const batchHold=!batchLoaded||batchCorrupt||!!batch.entries.length||!!batch.flight,ready=baseReady&&!batchHold;
 const rowsReady=!!report&&!!snapshot?.decisions&&!snapshot.loading&&!snapshot.error&&!!view&&!view.sync?.pending;
 const transferReady=rowsReady&&!busy&&!pending&&(!active||baseReady);
 const nameOf=(id:string)=>artifactAdminName(items.find(x=>x.id===id)?.name||viewRef.current?.stock?.items.find(x=>x.catalogId===id)?.name||'Артефакт',id);
 function rememberBatch(next:BatchState){sessionStorage.setItem(batchKey,JSON.stringify(next));batchRef.current=next;setBatch(next);}
 function setNext(v:C9View){viewRef.current=v;setView(v);onUpdate({stock:v});}
 function remember(p:Pending|null){if(p){sessionStorage.setItem(key,JSON.stringify(p));}else{sessionStorage.removeItem(key);sessionStorage.removeItem(oldKey);}pendingRef.current=p;setPending(p);}
 function start(title:string,description:string){if(locked.current)return false;locked.current=true;setBusy(true);onBusy(true);setAttempt(0);setJob({phase:'working',title,description});return true;}
 function end(){locked.current=false;if(alive.current){setBusy(false);onBusy(false);}}
 async function run(p?:Pending,action:'read'|'sync'='read'){
  if(!start(p?.label||(action==='read'?'Чтение инвентаря':'Проверка очереди'),p?'Отправляем запрос с сохранённым ID.':'Читаем состояние сервера.'))return;
  try{
   let next=await stock(owner,p&&!p.accepted?{action:'change',op:p.op}:{action:p?.accepted?'sync':action},setAttempt);if(!alive.current)return;setNext(next);
   if(p){
    if(!p.accepted){p={...p,accepted:true};remember(p);}
    if(next.sync?.pending){setJob({phase:'queued',title:p.label,description:'Запрос принят. Google Таблица подтверждает запись; повторная выдача не нужна.'});try{next=await stock(owner,{action:'sync'},setAttempt);if(!alive.current)return;setNext(next);}catch{if(alive.current)setJob({phase:'queued',title:p.label,description:'Запрос в очереди. Подтверждение проверяется автоматически.'});return;}}
    if(next.sync?.pending||next.sync?.status!=='synced'){setJob({phase:'queued',title:p.label,description:next.sync?.reason?explain(next.sync.reason):'Запись ещё не подтверждена. Проверяем автоматически.'});return;}
    const x=next.stock?.items.find(a=>a.catalogId===p!.op.catalogId);if(p.op.type==='rebind'&&p.op.sourceCell)await verifyPhysical({catalogId:p.op.catalogId,quantity:p.op.quantity,sourceCell:p.op.sourceCell});remember(null);
    setJob({phase:'working',title:p.label,description:'Google Таблица подтвердила запись. Обновляем список предметов…'});await refresh();
    if(alive.current)setJob({phase:'done',title:p.label,description:`Подтверждено таблицей. Количество ${p.before??'—'} → ${x?.confirmedQuantity||0}; надето ${p.beforeEquipped??'—'} → ${x?.confirmedEquipped||0}.${x?.cell?' Ячейка '+x.cell+'.':''}${p.op.type==='rebind'?' Старая запись перенесена, количество сохранено.':''}`});
   }else{if(next.sync?.pending){setJob({phase:'queued',title:'Ожидает подтверждения',description:next.sync.reason?explain(next.sync.reason):'Очередь записи ещё не подтверждена. Проверяем автоматически.'});}else{if(action==='sync')await refresh();setJob({phase:'done',title:action==='sync'?'Очередь подтверждена':'Инвентарь прочитан',description:next.active?'Состояние получено.':'Инвентарь ещё не подключён.'});}}
  }catch(e){if(!alive.current)return;const code=err(e);if(p&&!p.accepted&&knownRejected.has(code))remember(null);setJob({phase:'error',title:p?.label||'Ошибка чтения',description:explain(code)});if(['C106_SOURCE_CHANGED','C106_ALREADY_MANAGED'].includes(code))await refresh();}finally{end();}
 }
 useEffect(()=>{alive.current=true;try{const raw=sessionStorage.getItem(key),older=sessionStorage.getItem(oldKey);if(raw){const p:Pending=JSON.parse(raw);pendingRef.current=p;setPending(p);}else if(older){const op:Op=JSON.parse(older);remember({op,label:titles[op.type]+' '+op.catalogId+' × '+op.quantity,before:null,beforeEquipped:null,accepted:false});}const d=draftScope&&sessionStorage.getItem('sira-c5-drafts:'+draftScope);if(d)setDrafts(parseDrafts(Object.values(JSON.parse(d))));}catch{setJob({phase:'error',title:'Локальный черновик',description:'Не удалось прочитать сохранённый запрос или черновик.'});}return()=>{alive.current=false;onBusy(false);};},[owner]);
 useEffect(()=>{setBatchLoaded(false);setBatchCorrupt(false);try{const raw=sessionStorage.getItem(batchKey),b=raw?parseBatch(raw,owner):emptyBatch(owner);batchRef.current=b;setBatch(b);if(b.entries.length||b.flight){setBatchMode(true);setTab('legacy');}else setBatchMode(true);}catch{setBatchCorrupt(true);setJob({phase:'error',title:'Пакет изменений',description:batchMessage('BATCH_INVALID_STORAGE')});}finally{setBatchLoaded(true);}},[batchKey,owner]);
 useEffect(()=>{if(!snapshot?.stock||locked.current)return;viewRef.current=snapshot.stock;setView(snapshot.stock);},[snapshot?.stock]);
 useEffect(()=>{if(!pending?.accepted&&!view?.sync?.pending)return;const t=window.setInterval(()=>{if(locked.current||batchRef.current.flight)return;if(pendingRef.current?.accepted)void run(pendingRef.current);else if(!pendingRef.current)void run(undefined,'sync');},9000);return()=>window.clearInterval(t);},[pending?.accepted,view?.sync?.pending]);
 useEffect(()=>{if(!rowsReady||busy||!batchLoaded||batchCorrupt||batchRef.current.flight)return;const b=batchRef.current,next=promoteCatalogEntries(b,old,canRebind);if(next.entries.some((e,i)=>e.kind!==b.entries[i].kind)){try{rememberBatch(next);}catch{setBatchCorrupt(true);setJob({phase:'error',title:'Пакет',description:'Не удалось сохранить обновлённый пакет.'});}}},[rowsReady,busy,batchLoaded,batchCorrupt,report?.summary.sourceRevision,batch.entries.length,batch.flight]);

 function submit(type:Mode,id:string,count:number,row?:InventoryRow){
  if(locked.current||batchRef.current.entries.length||batchRef.current.flight||!ready||!id||!validQty(count))return;
  if(type==='rebind'&&(!rowsReady||!report||!row||!canRebind(row)||row.quantity!==count))return;
  const x=held.find(a=>a.catalogId===id);
  if(type==='spend'&&(!x||count>x.confirmedQuantity-x.confirmedEquipped)||type==='equip'&&(!x?.slotKey||x.confirmedQuantity<=x.confirmedEquipped)||type==='unequip'&&(!x||!x.confirmedEquipped))return;
  // Explicit row-level action (quantity is visible); no intermediate mode or pop-up.
  const op:Op={id:'C9-'+crypto.randomUUID().replace(/-/g,''),type,catalogId:id,quantity:count,...(type==='rebind'&&row&&report?{sourceCell:row.cell,sourceRaw:row.raw,sourceRevision:report.summary.sourceRevision}:{})};
  const p:Pending={op,label:`${titles[type]}: ${nameOf(id)} × ${count}`,before:x?.confirmedQuantity||0,beforeEquipped:x?.confirmedEquipped||0,accepted:false};
  try{remember(p);}catch{setJob({phase:'error',title:'Запрос не отправлен',description:'Не удалось сохранить ID операции. Используй обычную вкладку браузера.'});return;}void run(p);
 }
 async function decide(row:InventoryRow,kind:'catalog'|'legacy',id?:string){
  if(locked.current||batchHold||batchRef.current.entries.length||batchRef.current.flight||!report||!rowsReady||busy||pending)return;
  let d:Decision;try{d=makeDecision(report,row,kind,kind==='catalog'?id||null:null,null,'',new Set(items.map(a=>a.id)));}catch(e){setJob({phase:'error',title:'Решение не сохранено',description:err(e)});return;}
  const title=kind==='legacy'?'Оставить индивидуальным: '+artifactAdminText(row.raw):'Сохранить связь: '+artifactAdminText(row.raw);
  if(!start(title,'Проверяем актуальную версию решения.'))return;
  try{const v=await saveDirect(d,()=>journal(owner,{action:'read'}),(version,decision)=>journal(owner,{action:'save',expectedVersion:version,decisions:[decision]}),description=>{if(alive.current)setJob({phase:'working',title,description});});if(!alive.current)return;onUpdate({decisions:byCell(v.decisions)});setDrafts(p=>{const n={...p};delete n[decisionKey(owner,row.cell)];if(draftScope)try{sessionStorage.setItem('sira-c5-drafts:'+draftScope,JSON.stringify(n));}catch{}return n;});setJob({phase:'done',title,description:kind==='legacy'?'Решение подтверждено. Старый предмет, количество и эффекты сохранены без изменений.':'Соответствие сохранено. Физический перенос ещё не выполнен.'});}
  catch(e){if(alive.current){setJob({phase:'error',title,description:explain(err(e))});if(['SOURCE_CHANGED','SOURCE_ROW_CHANGED','REVIEW_ROW_CONFLICT'].includes(err(e)))await refresh();}}finally{end();}
 }
 function stage(row:InventoryRow,kind:BatchKind,id?:string){
  if(locked.current||!batchMode||!batchLoaded||batchCorrupt||batchRef.current.flight||!rowsReady||pending||!report)return;
  try{
   if(kind==='rebind'&&(!transferReady||!canRebind(row)))throw Error('BATCH_ROW_UNSAFE '+row.cell);
   if(kind!=='legacy'&&(!id||!items.some(a=>a.id===id)))throw Error('BATCH_CATALOG_CHANGED '+row.cell);
   rememberBatch(stageBatch(batchRef.current,{cell:row.cell,area:row.area,raw:row.raw,quantity:row.quantity,kind,catalogId:kind==='legacy'?null:id!}));setJob(null);
  }catch(e){setJob({phase:'error',title:'Пакет изменений',description:batchMessage(err(e))});}
 }
 function unstage(cell:string){if(locked.current||batchCorrupt)return;try{rememberBatch(removeBatch(batchRef.current,cell));setJob(null);}catch(e){setJob({phase:'error',title:'Пакет изменений',description:batchMessage(err(e))});}}
 function clearBatch(){if(locked.current||batchRef.current.flight||batchCorrupt)return;try{rememberBatch({...batchRef.current,entries:[],started:false});setJob(null);}catch(e){setJob({phase:'error',title:'Пакет изменений',description:batchMessage(err(e))});}}
 async function verifyPhysical(op:{catalogId:string;sourceCell:string;quantity:number}){
  const c=new AbortController(),r=await readReport(owner,c.signal),v=await stock(owner,{action:'read'},setAttempt,c.signal);
  if(!alive.current)throw Error('BATCH_PAUSED');
  viewRef.current=v;setView(v);onUpdate({report:r,stock:v,error:undefined});
  if(!transferReadback(r,v,op))throw Error('BATCH_READBACK_UNCONFIRMED');
 }
 function singleTransfer(row:InventoryRow,id:string){
  if(locked.current||!transferReady||batchHold||!canRebind(row))return;
  try{rememberBatch(stageBatch(emptyBatch(owner),{cell:row.cell,area:row.area,raw:row.raw,quantity:row.quantity,kind:'rebind',catalogId:id}));setBatchMode(true);void saveBatch();}catch(e){setJob({phase:'error',title:'Перенос',description:batchMessage(err(e))});}
 }
 async function saveBatch(){
  if(locked.current||!batchLoaded||batchCorrupt||pendingRef.current||!batchRef.current.entries.length)return;
  const title='Перенос и сохранение',before=batchRef.current;
  if(!start(title,'Проверяем выбранные строки и серверное состояние.'))return;
  try{
   const next=await runBatch(before,{
    snapshot:async()=>{const c=new AbortController();const [report,view]=await Promise.all([readReport(owner,c.signal),stock(owner,{action:'read'},setAttempt,c.signal)]);if(alive.current){viewRef.current=view;setView(view);onUpdate({report,stock:view,error:undefined});}return {report,stock:view,old:oldRows(report,view)};},
    readJournal:()=>journal(owner,{action:'read'}),
    saveJournal:(version,ds)=>journal(owner,{action:'save',expectedVersion:version,decisions:ds}),
    change:op=>stock(owner,{action:'change',op},setAttempt),
    sync:()=>stock(owner,{action:'sync'},setAttempt),
    connect:()=>connectOnly(owner,setAttempt),
    verifyTransfer:verifyPhysical,
    persist:rememberBatch,
    onStock:setNext,
    onJournal:v=>onUpdate({decisions:byCell(v.decisions)}),
    progress:(description,b)=>{if(alive.current)setJob({phase:'working',title,description:description+' · '+b.done.length+'/'+(b.done.length+b.entries.length)});},
    id:()=> 'C9-'+crypto.randomUUID().replace(/-/g,''),
    alive:()=>alive.current,
    canRebind,
    validCatalog:id=>items.some(x=>x.id===id),
   });
   if(!alive.current)return;
   setDrafts(p=>{const n={...p};for(const e of next.done)delete n[decisionKey(owner,e.cell)];if(draftScope)try{sessionStorage.setItem('sira-c5-drafts:'+draftScope,JSON.stringify(n));}catch{}return n;});
   setJob({phase:'working',title,description:'Все строки подтверждены. Обновляем инвентарь.'});
   await refresh();
   if(alive.current)setJob({phase:'done',title:next.done.some(e=>e.kind==='rebind')?'Перенос подтверждён таблицей':'Решения сохранены',description:'Подтверждено '+next.done.length+' строк: '+next.done.filter(e=>e.kind==='rebind').length+' перенесено в таблице, '+next.done.filter(e=>e.kind==='catalog').length+' связей сохранено без переноса, '+next.done.filter(e=>e.kind==='legacy').length+' оставлено индивидуальными.'});
  }catch(e){
   if(alive.current){const b=batchRef.current,c=err(e);setJob({phase:['BATCH_WAITING_CONFIRMATION','BATCH_READBACK_UNCONFIRMED'].includes(c)?'queued':'error',title:'Пакет приостановлен',description:'Подтверждено '+b.done.length+', осталось '+b.entries.length+'. '+batchMessage(c)});await refresh();}
  }finally{end();}
 }
 async function activate(){
  if(locked.current||batchHold||!report||!rowsReady||busy||pending||active||report.summary.status!=='CANDIDATE_EMPTY')return;
  if(!start('Подключение пустого инвентаря','Проверяем пустую таблицу.'))return;
  try{const next=await stock(owner,{action:'activate',approval:'ENABLE_EMPTY_OWNER_C9',sourceRevision:report.summary.sourceRevision},setAttempt);if(!next.active||next.sync?.pending)throw Error('C10_ACTIVATION_UNCONFIRMED');if(!alive.current)return;setNext(next);await refresh();if(alive.current)setJob({phase:'done',title:'Инвентарь подключён',description:'Подтверждено таблицей. Имущество не изменено.'});}catch(e){if(alive.current){setJob({phase:'error',title:'Подключение не подтверждено',description:explain(err(e))});await refresh();}}finally{end();}
 }

 const counts=report?old.reduce((c,r)=>{c[rowState(decisions[r.cell],report,r)]++;return c;},{unresolved:0,individual:0,matched:0}):{unresolved:0,individual:0,matched:0};
 const visible=report?old.filter(r=>(rowFilter==='all'||rowState(decisions[r.cell],report,r)===rowFilter)&&norm(r.raw+' '+r.cell+' '+(r.catalogId||'')).includes(norm(q))):[];
 const shown=held.filter(x=>norm(x.name+' '+x.catalogId+' '+x.cell).includes(norm(q)));
 const candidates=report?bulkCandidates(visible,report,decisions,new Set(items.map(a=>a.id)),active,canRebind).filter(e=>!batch.entries.some(x=>x.cell===e.cell)&&(!batch.entries.length||!batch.done.some(x=>x.cell===e.cell))):[];
 const bulkCount=Math.min(candidates.length,MAX_BATCH-batch.entries.length-(batch.entries.length?batch.done.length:0));
 const savedCandidates=report?bulkCandidates(old.filter(r=>rowState(decisions[r.cell],report,r)==='matched'),report,decisions,new Set(items.map(a=>a.id)),active,canRebind):[];
 function transferSaved(){if(locked.current||!transferReady||batchHold||!savedCandidates.length)return;try{rememberBatch(bulkStage(emptyBatch(owner),savedCandidates));setBatchMode(true);setTab('legacy');setRowFilter('matched');void saveBatch();}catch(e){setJob({phase:'error',title:'Перенос сохранённых связей',description:batchMessage(err(e))});}}

 function selectAll(){if(locked.current||!batchLoaded||batchCorrupt||batchRef.current.flight||!rowsReady||pendingRef.current||!bulkCount||active&&!baseReady)return;try{rememberBatch(bulkStage(batchRef.current,candidates));setBatchMode(true);setJob(null);}catch(e){setJob({phase:'error',title:'Массовый выбор',description:batchMessage(err(e))});}}
 const rowLocked=!rowsReady||!!pending||!batchLoaded||batchCorrupt||!!batch.flight||(!batchMode&&batchHold);
 return <div className="c106-desk"><header className="sirair-line"><div><h3>{name}</h3><small>{view?active?'Инвентарь подключён':'Не подключён':'Читаем состояние'}</small></div><button type="button" disabled={busy||snapshot?.loading} onClick={()=>void refresh()}>Обновить</button></header>
 <div className="c107-feedback"><Progress job={job} attempt={attempt}/>{pending&&<div className="c106-pending"><strong>{pending.label}</strong><p>{pending.accepted?'Запрос принят, ждём подтверждения.':'Результат неизвестен. Сохранён ID исходного запроса.'}</p><button disabled={busy} type="button" onClick={()=>void run(pending)}>{pending.accepted?'Проверить операцию':'Повторить тот же запрос'}</button></div>}{batchMode&&!batchCorrupt&&(tab==='legacy'||!!batch.entries.length||!!batch.flight)&&<BatchPanel batch={batch} busy={busy} disabled={!!pending||!batchLoaded||!items.length} onSave={()=>void saveBatch()} onRemove={unstage} onClear={clearBatch} onClose={()=>{setBatchMode(false);setJob(null);}} nameOf={nameOf}/>}</div>
 {snapshot?.loading&&<Progress job={{phase:'working',title:'Читаем данные персонажа',description:'Получаем старые записи, решения и управляемое имущество.'}}/>}{snapshot?.error&&<p role="alert">{explain(snapshot.error)} <button type="button" disabled={busy} onClick={()=>void refresh()}>Повторить чтение</button></p>}
 <div className="c106-tabs">{([['legacy','Старые записи · '+old.length],['stock','Инвентарь · '+held.length],['grant','Выдать']] as const).map(([k,t])=><button type="button" key={k} aria-pressed={tab===k} disabled={busy} onClick={()=>{setTab(k);setQ('');}}>{t}</button>)}</div>
 {!active&&view&&report&&<div className="c106-panel"><strong>Инвентарь не подключён</strong>{report.summary.status==='CANDIDATE_EMPTY'?<button className="sirair-primary" disabled={!rowsReady||busy||!!pending||batchHold} onClick={()=>void activate()}>Подключить пустой инвентарь</button>:<p>Выбери нужные старые записи и нажми «Перенести в таблицу». Подключение выполнится автоматически, остальные вещи останутся как были.</p>}</div>}

 {tab==='legacy'&&<div className="c106-panel"><div className="sirair-line"><h4>Старое имущество</h4><small>{rowsReady?old.length+' записей':'Данные проверяются'}</small>{!batchMode&&<button type="button" className="sirair-primary" disabled={busy||!!pending||!batchLoaded||batchCorrupt} onClick={()=>{setBatchMode(true);setJob(null);}}>Массовое редактирование</button>}</div><div className="c107-filters">{([['unresolved',`Нужно решить (${counts.unresolved})`],['matched',`Связь сохранена (${counts.matched})`],['individual',`Индивидуальные (${counts.individual})`],['all',`Все (${old.length})`]] as const).map(([k,t])=><button type="button" key={k} aria-pressed={rowFilter===k} onClick={()=>setRowFilter(k)} disabled={busy}>{t}</button>)}</div>{savedCandidates.length>0&&<div className="c111-saved-transfer"><div><strong>{savedCandidates.length} сохранённых связей готовы к переносу</strong><small>Только выбранные ранее соответствия; особые записи и экипировка не изменяются.</small></div><button type="button" className="sirair-primary" disabled={!transferReady||batchHold} onClick={transferSaved}>Перенести сохранённые ({Math.min(MAX_BATCH,savedCandidates.length)})</button></div>}<input aria-label="Поиск старой записи" placeholder="Поиск по названию или ячейке" value={q} onChange={e=>setQ(e.target.value)}/>{batchMode&&<div className="c1082-bulk-toolbar"><div><strong>Массовый выбор</strong><small>Точные совпадения и сохранённые связи в текущем фильтре. Остальные отметь вручную.</small></div><button type="button" className="sirair-primary" disabled={busy||rowLocked||!bulkCount||active&&!baseReady} onClick={selectAll}>Выбрать точные и сохранённые ({bulkCount})</button>{candidates.length>bulkCount&&<small>Максимум {MAX_BATCH} в пакете. После сохранения можно выбрать следующие.</small>}</div>}{report&&visible.map(r=><LegacyRow key={r.cell+':'+r.raw} row={r} report={report} decision={decisions[r.cell]} draft={drafts[decisionKey(owner,r.cell)]} items={items} ready={batchMode?transferReady:transferReady&&!batchHold} active={active} busy={busy} disabled={rowLocked} batchMode={batchMode} staged={batch.entries.find(e=>e.cell===r.cell)} onRemove={()=>unstage(r.cell)} onBind={(r,id)=>batchMode?stage(r,'rebind',id):singleTransfer(r,id)} onDecision={(r,k,id)=>batchMode?stage(r,k,id):void decide(r,k,id)} onDescribe={setDetail}/>)}{rowsReady&&!visible.length&&<p>{old.length?'Нет записей в выбранном фильтре.':'Старых записей нет.'}</p>}
 {draftScope&&<details><summary>Прежние черновики (служебное)</summary><small>Черновики не изменяют имущество; выбери действие в нужной строке.</small><div className="sirair-choice"><button type="button" disabled={!Object.keys(drafts).length||busy} onClick={()=>{const payload={schema:'SIRA_C5_REVIEW_DRAFT_V1',migrationAuthorized:false,createdAt:new Date().toISOString(),decisions:Object.values(drafts)};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='SIRA_C5_REVIEW_DECISIONS.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Экспорт черновиков</button><label>Импорт черновиков<input type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(!f)return;try{if(f.size>5*1024*1024)throw Error('Файл слишком большой');const v=JSON.parse(await f.text());if(v.schema!=='SIRA_C5_REVIEW_DRAFT_V1'||v.migrationAuthorized!==false)throw Error('Неизвестный формат');const incoming=parseDrafts(v.decisions);const next={...drafts,...incoming};sessionStorage.setItem('sira-c5-drafts:'+draftScope,JSON.stringify(next));setDrafts(next);setJob({phase:'done',title:'Черновики загружены',description:'Имущество не менялось. Используй кнопки непосредственно у строк.'});}catch(e){setJob({phase:'error',title:'Импорт не выполнен',description:err(e)});}}}/></label></div></details>}</div>}
 {tab==='stock'&&<div className="c106-panel"><input aria-label="Поиск предмета" placeholder="Название, номер или ячейка" value={q} onChange={e=>setQ(e.target.value)}/>{shown.map(x=><ManagedRow key={x.catalogId} item={x} ready={ready} busy={busy} onAction={submit} onDescribe={setDetail}/>)}{view&&!shown.length&&<p>Управляемых предметов нет.</p>}</div>}
 {tab==='grant'&&<div className="c106-panel"><h4>Выдать {name}</h4><CatalogSelect items={items} value={chosen} onChange={setChosen} disabled={busy}/><div className="c107-row-actions"><label>Количество<input type="number" value={qty} min="1" max="10000" disabled={busy} onChange={e=>setQty(e.target.value)}/></label><button type="button" className="sirair-primary" disabled={!ready||!chosen||!validQty(qty)} onClick={()=>submit('grant',chosen,Number(qty))}>Выдать {validQty(qty)?qty:''} шт.</button>{chosen&&<button type="button" onClick={()=>setDetail(chosen)}>Описание</button>}</div>{!ready&&<small>{batchHold?'Сначала сохрани или очисти пакет старых записей.':'Сначала подключи инвентарь и дождись подтверждения предыдущего запроса.'}</small>}</div>}
 {detail&&<ArtifactDescription showId id={detail} onClose={()=>setDetail('')}/>}
 </div>;
}
export default function AdminInventoryReview({characters,draftScope}:{characters:AdminCharacterSummary[];draftScope:string}){
 const [owners,setOwners]=useState<Owner[]>([]),[selected,setSelected]=useState(''),[search,setSearch]=useState(''),[player,setPlayer]=useState(''),[filter,setFilter]=useState<Filters>('all'),[items,setItems]=useState<ArtifactSummary[]>([]),[registryBusy,setRegistryBusy]=useState(true),[registryError,setRegistryError]=useState(''),[catalogError,setCatalogError]=useState(''),[reload,setReload]=useState(0),[snapshots,setSnapshots]=useState<Record<string,OwnerSnapshot>>({}),[operationBusy,setOperationBusy]=useState(false),[scanBusy,setScanBusy]=useState(false),[scanCount,setScanCount]=useState({done:0,total:0,failed:0}),[service,setService]=useState(false);
 const byName=useMemo(()=>new Map(characters.map(c=>[c.id,c])),[characters]),catalogMap=useMemo(()=>new Map(items.map(a=>[a.id,a])),[items]),players=useMemo(()=>[...new Set(characters.map(c=>c.player).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru')),[characters]);
 const alive=useRef(true),scanController=useRef<AbortController|null>(null),reads=useRef(new Map<string,{controller:AbortController;promise:Promise<void>}>()),generations=useRef(new Map<string,number>()),scanLock=useRef(false),operationRef=useRef(false),selectedRef=useRef(''),snapshotRef=useRef<Record<string,OwnerSnapshot>>({});
 const put=(owner:string,patch:Partial<OwnerSnapshot>)=>{if(!alive.current)return;snapshotRef.current={...snapshotRef.current,[owner]:{...snapshotRef.current[owner],...patch}};setSnapshots(snapshotRef.current);};
 function invalidate(owner:string,patch:Partial<OwnerSnapshot>){generations.current.set(owner,(generations.current.get(owner)||0)+1);const old=reads.current.get(owner);if(old){old.controller.abort();reads.current.delete(owner);}put(owner,{...patch,loading:false});}
 function readOwner(owner:string):Promise<void>{
  const prev=reads.current.get(owner);if(prev)return prev.promise;
  const controller=new AbortController(),generation=(generations.current.get(owner)||0)+1;generations.current.set(owner,generation);put(owner,{loading:true,error:undefined});
  const valid=()=>alive.current&&!controller.signal.aborted&&generations.current.get(owner)===generation;
  const promise=loadSnapshot(owner,controller.signal).then(result=>{if(valid())put(owner,{...result,loading:false,error:undefined});},e=>{if(valid())put(owner,{loading:false,error:err(e)});}).finally(()=>{if(reads.current.get(owner)?.controller===controller)reads.current.delete(owner);});
  reads.current.set(owner,{controller,promise});return promise;
 }
 async function scan(list:Owner[],onlyMissing=false){
  if(scanLock.current)return;const todo=list.filter(o=>o.owner&&o.owner!=='lotta-farren'&&!o.issues.length&&(!onlyMissing||!summarize(snapshotRef.current[o.owner])));
  if(!todo.length)return;
  // Prioritize the selected owner, then read one at a time; user can open another owner
  // without waiting for the whole queue. No writes or migration requests during scan.
  todo.sort((a,b)=>Number(b.owner===selectedRef.current)-Number(a.owner===selectedRef.current));const controller=new AbortController();scanController.current=controller;scanLock.current=true;setScanBusy(true);setScanCount({done:0,total:todo.length,failed:0});let done=0,failed=0;
  try{await readQueue(todo,async o=>{while(operationRef.current&&!controller.signal.aborted)await new Promise<void>(r=>window.setTimeout(r,500));if(controller.signal.aborted)return;await readOwner(o.owner);if(controller.signal.aborted||!alive.current)return;done++;if(snapshotRef.current[o.owner]?.error)failed++;setScanCount({done,total:todo.length,failed});},controller.signal,1);}
  finally{if(scanController.current===controller){scanLock.current=false;if(alive.current)setScanBusy(false);}}
 }
 function changeBusy(b:boolean){operationRef.current=b;setOperationBusy(b);}
 function select(id:string){selectedRef.current=id;setSelected(id);if(id!=='lotta-farren'&&!owners.find(o=>o.owner===id)?.issues.length&&!summarize(snapshotRef.current[id]))void readOwner(id);}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;scanController.current?.abort();scanLock.current=false;for(const x of reads.current.values())x.controller.abort();reads.current.clear();};},[]);
 useEffect(()=>{const c=new AbortController();setRegistryBusy(true);setRegistryError('');readReport('',c.signal).then(d=>{if(c.signal.aborted)return;const list:Owner[]=d.owners;setOwners(list);const id=list.some(o=>o.owner===selectedRef.current)||selectedRef.current==='lotta-farren'?selectedRef.current:list.find(o=>o.owner&&!o.issues.length)?.owner||'lotta-farren';selectedRef.current=id;setSelected(id);void scan(list);},e=>{if(!c.signal.aborted)setRegistryError(err(e));}).finally(()=>{if(!c.signal.aborted)setRegistryBusy(false);});setCatalogError('');loadArtifactCatalog().then(x=>{if(!c.signal.aborted)setItems(x);},e=>{if(!c.signal.aborted)setCatalogError(err(e));});return()=>c.abort();},[reload]);
 const all=[...owners.filter(o=>o.owner!=='lotta-farren'),{owner:'lotta-farren',issues:[]}];
 const searchList=all.filter(o=>{const c=byName.get(o.owner);return (!player||c?.player===player)&&norm([o.owner,c?.name,c?.player,o.owner==='lotta-farren'?'Лотта':''].join(' ')).includes(norm(search));});
 const list=searchList.filter(o=>o.owner==='lotta-farren'?filter==='all':matchesFilter(snapshots[o.owner],filter));
 const sortRank=(o:Owner)=>{const s=snapshots[o.owner],c=summarize(s);return c?.unresolved?0:s?.error||o.issues.length?1:!c?2:c.matched?3:c.individual?4:5;};
 list.sort((a,b)=>sortRank(a)-sortRank(b)|| (byName.get(a.owner)?.name||a.owner).localeCompare(byName.get(b.owner)?.name||b.owner,'ru'));
 const blocked=owners.find(o=>o.owner===selected)?.issues,person=byName.get(selected);
 const counts=Object.fromEntries((Object.keys(labels) as Filters[]).map(k=>[k,searchList.filter(o=>o.owner==='lotta-farren'?k==='all':matchesFilter(snapshots[o.owner],k)).length]));
 return <section className="sirair c106-workspace c107-workspace"><header className="sirair-header"><div><h2>Артефакты персонажей</h2><small>Версия C112</small></div><button type="button" disabled={registryBusy||scanBusy||operationBusy} onClick={()=>setReload(n=>n+1)}>Обновить всех</button></header>
 <AdminArtifactImages items={items}/>
 {registryBusy&&<Progress job={{phase:'working',title:'Загрузка персонажей',description:'Читаем список персонажей.'}}/>}{registryError&&<p role="alert">{explain(registryError)}</p>}{catalogError&&<p role="alert">Каталог: {catalogError}</p>}
 {scanCount.total>0&&<div className="c107-scan" role="status"><div className="sirair-line"><strong>{scanBusy?operationBusy?'Проверка списка приостановлена на время операции':'Проверяем старые предметы':'Проверка списка завершена'}</strong><span>{scanCount.done}/{scanCount.total} · ошибок {scanCount.failed}</span></div><progress max={scanCount.total} value={scanCount.done}/>{scanCount.failed>0&&!scanBusy&&<button type="button" disabled={operationBusy} onClick={()=>void scan(owners,true)}>Повторить непроверенные</button>}</div>}
 <div className="sirair-work"><aside className="sirair-owners c107-owners"><label>Поиск персонажа<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Имя, игрок или ID"/></label><label>Игрок<select value={player} onChange={e=>setPlayer(e.target.value)}><option value="">Все игроки</option>{players.map(p=><option key={p}>{p}</option>)}</select></label><div className="c107-owner-filters">{(Object.keys(labels) as Filters[]).map(f=><button type="button" key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}><span>{labels[f]}</span><strong>{counts[f]}</strong></button>)}</div><div className="sirair-owner-list">{list.map(o=>{const s=snapshots[o.owner],c=summarize(s);return <button type="button" className="sirair-owner c107-owner" key={o.owner} aria-pressed={o.owner===selected} disabled={operationBusy||!o.owner} onClick={()=>select(o.owner)}><strong>{byName.get(o.owner)?.name||(o.owner==='lotta-farren'?'Лотта':o.owner)}</strong><small>{byName.get(o.owner)?.player||o.owner}</small>{o.owner==='lotta-farren'?<small>Отдельный инвентарь</small>:o.issues.length?<small className="c107-warn">Ошибка реестра</small>:s?.loading?<small>Проверяется…</small>:s?.error?<small className="c107-warn">Ошибка чтения</small>:c?<span className="c107-owner-counts">{c.unresolved>0&&<b className="c107-state unresolved">{c.unresolved} решить</b>}{c.matched>0&&<b className="c107-state matched">{c.matched} связь</b>}{c.individual>0&&<b className="c107-state individual">{c.individual} инд.</b>}{c.total===0&&<small>Нет старых записей</small>}</span>:<small>{s?.stock?.sync?.pending?'Ожидает подтверждения':'Ещё не проверен'}</small>}</button>})}{!list.length&&<p>По выбранному фильтру никого нет.</p>}</div></aside>
 <div className="sirair-detail">{selected==='lotta-farren'?<LottaStockAdminC8 onBusy={changeBusy}/>:selected&&blocked?.length?<p role="alert">Реестр: {blocked.join(', ')}</p>:selected?<OwnerDesk key={selected} owner={selected} name={person?.name||selected} items={items} snapshot={snapshots[selected]} refresh={()=>readOwner(selected)} onUpdate={p=>invalidate(selected,p)} onBusy={changeBusy} draftScope={draftScope}/>:<p>Выбери персонажа.</p>}</div></div>
 <details className="c106-service" onToggle={e=>setService(e.currentTarget.open)}><summary>Служебные операции массового подключения</summary>{service&&<div className="c106-panel"><BulkConnectC9 loading={operationBusy||scanBusy} candidates={Object.values(snapshots).filter(s=>!s.stock?.active&&!s.error&&!s.loading&&s.report?.summary.status==='CANDIDATE_EMPTY').map(s=>({owner:s.report!.summary.owner,sourceRevision:s.report!.summary.sourceRevision}))} onDone={()=>void scan(owners)}/><LegacyConnectC10 catalog={catalogMap} loading={operationBusy||scanBusy} candidates={Object.values(snapshots).filter(s=>!s.stock?.active&&!s.error&&!s.loading&&!!s.report?.summary.entries).map(s=>({owner:s.report!.summary.owner,name:byName.get(s.report!.summary.owner)?.name||s.report!.summary.owner}))} onDone={()=>void scan(owners)}/></div>}</details>
 </section>;
}
