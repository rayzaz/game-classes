import React,{useEffect,useMemo,useRef,useState} from 'react';
import {IMAGE_EVENT,loadImageIndex,imageUrl} from './artifact-image-client-v109';
import './artifact-catalog-v492.css';
export type ArtifactSummary={id:string;name:string;rarity:string;category:string;slotKey:string|null;mechanicsStatus:string;activeDrop:false};
type ArtifactDetail=ArtifactSummary&{description:string;type:string;details:Record<string,string|number|boolean>;effects:Record<string,string|number|boolean>[]};
// Presentation only: canonical names, raw rows and identifiers remain untouched.
export function artifactDisplayName(name:string,id?:string|null):string {
 const variants:Record<string,string>={'ART-0153':'урон +30','ART-0161':'стоимость −40 MP','ART-0169':'длительность +1 ход'};
 const variant=id&&variants[id];
 return variant&&name==='Обложка на карту'?`${name} (${variant})`:name;
}
export function artifactDisplayText(raw:string,showId=false):string {
 const m=raw.match(/^\s*(?:СИРА\s+C9\s*[-–—]\s*)?(ART-\d{4})\s+(.+?)\s*$/iu);
 if(!m)return raw;
 const quantity=m[2].match(/^(.*?)\s+(\d+\s*шт\.?)$/iu);
 const id=m[1].toUpperCase();const title=quantity?artifactDisplayName(quantity[1],id)+' '+quantity[2]:artifactDisplayName(m[2],id);
 return showId?id+' · '+title:title;
}
export function artifactAdminName(name:string,id?:string|null):string {return id?`${id} · ${artifactDisplayName(name,id)}`:artifactDisplayName(name,id);}
export function artifactAdminText(raw:string):string {return artifactDisplayText(raw,true);}
const endpoint='/.netlify/functions/artifact-catalog-v492';
let summaryPromise:Promise<ArtifactSummary[]>|undefined;
const detailCache=new Map<string,Promise<ArtifactDetail>>();
async function get(path:string){const r=await fetch(endpoint+path,{credentials:'same-origin'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Каталог недоступен');return d;}
export function loadArtifactCatalog(){if(!summaryPromise)summaryPromise=get('').then(d=>{if(!Array.isArray(d.items))throw Error('Некорректный каталог');return d.items as ArtifactSummary[];}).catch(e=>{summaryPromise=undefined;throw e;});return summaryPromise;}
function loadDetail(id:string){let p=detailCache.get(id);if(!p){p=get('?id='+encodeURIComponent(id)).then(d=>d.item as ArtifactDetail).catch(e=>{detailCache.delete(id);throw e;});detailCache.set(id,p);}return p;}
const colors:Record<string,string>={'Слабый':'#a1a1aa','Средний':'#86c69e','Сильный':'#8cb9f5','Легендарный':'#e5bf74','Мифический':'#d7a2ef'};
export function ArtifactImage({id,large=false}:{id:string;large?:boolean}){
 const [failed,setFailed]=useState(false),[src,setSrc]=useState(''),[ready,setReady]=useState(false);const retried=useRef(false);
 useEffect(()=>{let alive=true;const load=()=>{retried.current=false;setFailed(false);setReady(false);loadImageIndex().then(index=>{if(alive){setSrc(imageUrl(index,id));setReady(true);}});};setSrc('');load();window.addEventListener(IMAGE_EVENT,load);return()=>{alive=false;window.removeEventListener(IMAGE_EVENT,load);};},[id]);
 function imageError(){if(retried.current){setFailed(true);return;}retried.current=true;loadImageIndex(true).then(index=>{const next=imageUrl(index,id);if(next&&next!==src)setSrc(next);else setFailed(true);});}

 return <div className={'sira492-image'+(large?' sira492-image-large':'')}>
  {src&&!failed?<img src={src} loading="lazy" decoding="async" alt="" onError={imageError}/>:<div className="sira492-placeholder"><span aria-hidden="true">◇</span><small>{ready?'Нет изображения':'Загрузка…'}</small></div>}
 </div>;
}
export function ArtifactCard({item,onOpen,children,test=false,showId=false}:{item:ArtifactSummary;onOpen:()=>void;children?:React.ReactNode;test?:boolean;showId?:boolean}){
 return <article className="sira492-card" style={{'--artifact-rarity':colors[item.rarity]||'#a1a1aa'} as React.CSSProperties}>
  <button className="sira492-card-open" type="button" onClick={onOpen} aria-label={'Описание: '+artifactDisplayName(item.name,item.id)}><ArtifactImage key={item.id} id={item.id}/><small className="sira492-rarity">{item.rarity}</small><strong>{artifactDisplayName(item.name,item.id)}</strong>{showId&&<small>{item.id}</small>}<small>{item.category}</small></button>
  {test&&<small>Тестовый экземпляр · без эффектов</small>}{children}
 </article>;
}
export function ArtifactDescription({id,onClose,showId=false}:{id:string;onClose:()=>void;showId?:boolean}){
 const [data,setData]=useState<ArtifactDetail|null>(null),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=dialog.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 useEffect(()=>{let alive=true;setData(null);setError('');loadDetail(id).then(d=>{if(alive)setData(d);},e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[id]);
 return <dialog ref={dialog} className="nero-panel sira492-description" aria-label="Описание артефакта" onCancel={e=>{e.preventDefault();onClose();}}>
  <button type="button" className="nero-button" onClick={onClose}>Закрыть описание</button>
  {error?<p role="alert">{error}</p>:data?<><div className="sira492-description-head"><ArtifactImage key={data.id} id={data.id} large/><div><small>{data.rarity}</small><h3>{artifactDisplayName(data.name,data.id)}</h3>{showId&&<p>{data.id}</p>}<p>{data.category}</p>{showId&&data.mechanicsStatus&&<p>Механика: {data.mechanicsStatus}</p>}</div></div><p className="sira492-copy">{data.description||'Описание не указано'}</p>{Object.keys(data.details).length>0&&<details><summary>Условия и ограничения</summary><dl>{Object.entries(data.details).map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{String(v)}</dd></React.Fragment>)}</dl></details>}{data.effects.length>0&&<details><summary>Эффекты из каталога (не активированы)</summary>{data.effects.map((e,i)=><dl key={i}>{Object.entries(e).filter(([k])=>k!=='ID эффекта').map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{String(v)}</dd></React.Fragment>)}</dl>)}</details>}</>:<p>Загрузка описания…</p>}
 </dialog>;
}
export function ArtifactCatalogBrowser(){
 const [open,setOpen]=useState(false),[items,setItems]=useState<ArtifactSummary[]>([]),[error,setError]=useState(''),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[limit,setLimit]=useState(24),[detail,setDetail]=useState('');
 useEffect(()=>{if(!open)return;let alive=true;setError('');loadArtifactCatalog().then(d=>{if(alive)setItems(d);},e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[open]);
 const filtered=useMemo(()=>items.filter(i=>(!category||i.category===category)&&(!query||[i.name,i.id,i.rarity].join(' ').toLowerCase().includes(query.trim().toLowerCase()))),[items,category,query]);
 return <section className="nero-panel"><button type="button" className="nero-button" onClick={()=>setOpen(!open)}>{open?'Скрыть каталог':'Каталог артефактов'}</button>{open&&<><p>Каталог V0.6 · справочник, не магазин. Выпадения отключены.</p>{error&&<p role="alert">{error}</p>}{!items.length&&!error&&<p>Загрузка каталога…</p>}<div className="sira492-filters"><input aria-label="Поиск артефактов" placeholder="Название, редкость" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}}/><select aria-label="Категория" value={category} onChange={e=>{setCategory(e.target.value);setLimit(24);}}><option value="">Все категории</option>{Array.from(new Set(items.map(i=>i.category))).map(c=><option key={c}>{c}</option>)}</select></div>{items.length>0&&<p>Найдено: {filtered.length} из {items.length}</p>}{detail&&<ArtifactDescription id={detail} onClose={()=>setDetail('')}/>}<div className="sira492-grid">{filtered.slice(0,limit).map(i=><ArtifactCard key={i.id} item={i} onOpen={()=>setDetail(i.id)}/>)}</div>{filtered.length>limit&&<button type="button" className="nero-button" onClick={()=>setLimit(n=>n+24)}>Показать ещё</button>}</>}</section>;
}
