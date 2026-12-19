import React,{useEffect,useMemo,useRef,useState} from 'react';
import {artifactAdminName,type ArtifactSummary} from '../player/ArtifactCatalogV492';
import {IMAGE_ENDPOINT,type ImageIndex,loadImageIndex,imageUrl,invalidateImages} from '../player/artifact-image-client-v109';
import './admin-artifact-images-v109.css';

type Row={key:number;file:File;id:string;result?:'saved'|'error';message?:string;editing?:boolean};
const emptyIndex:ImageIndex={staticIds:new Set<string>(),uploaded:{},online:false};
const normalize=(t:string)=>t.normalize('NFC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
const supported=(f:File)=>/\.(png|jpe?g|webp|avif)$/i.test(f.name)&&f.size>0&&f.size<=25*1024*1024;
function match(file:File,items:ArtifactSummary[]){
 const ids=[...new Set((file.name.match(/ART-\d{4}/gi)||[]).map(x=>x.toUpperCase()))];if(ids.length)return ids.length===1&&items.some(x=>x.id===ids[0])?ids[0]:'';
 const stem=normalize(file.name.replace(/\.[^.]+$/,'').replace(/\s*\(\d+\)$/,''));
 const exact=items.filter(x=>normalize(x.name)===stem);return exact.length===1?exact[0].id:'';
}
async function encode(f:File){
 if(!supported(f))throw Error('Нужен PNG, JPG, WebP или AVIF до 25 МБ.');
 const bitmap=await createImageBitmap(f);
 try{
  if(bitmap.width<1||bitmap.height<1||bitmap.width*bitmap.height>80_000_000)throw Error('Слишком большое разрешение.');
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=768;
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Не удалось открыть изображение.');
  ctx.fillStyle='#25242c';ctx.fillRect(0,0,768,768);
  const k=Math.min(768/bitmap.width,768/bitmap.height),w=bitmap.width*k,h=bitmap.height*k;
  ctx.drawImage(bitmap,(768-w)/2,(768-h)/2,w,h);
  const out=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.86));
  if(!out||out.type!=='image/webp'||out.size>750000)throw Error('Не удалось получить WebP до 750 КБ.');
  return out;
 }finally{bitmap.close();}
}
function LocalPreview({file}:{file:File}){const [url,setUrl]=useState('');useEffect(()=>{const u=URL.createObjectURL(file);setUrl(u);return()=>URL.revokeObjectURL(u);},[file]);return url?<img className="a109-thumb" src={url} alt="" loading="lazy"/>:null;}
const messages:Record<string,string>={IMAGE_CHANGED:'Изображение уже изменено. Обнови список и проверь замену.',INVALID_WEBP:'Сервер не принял формат WebP.',IMAGE_TOO_LARGE:'Изображение слишком большое.',IMAGE_UNCONFIRMED:'Сохранение не подтверждено. Повтор безопасен.',ADMIN_REQUIRED:'Нужны права администратора.',UNKNOWN_ID:'В каталоге нет этого номера.'};
export default function AdminArtifactImages({items}:{items:ArtifactSummary[]}){
 const [open,setOpen]=useState(false),[index,setIndex]=useState<ImageIndex>(emptyIndex),[checking,setChecking]=useState(false),[rows,setRows]=useState<Row[]>([]),[busy,setBusy]=useState(false),[replace,setReplace]=useState(false),[filter,setFilter]=useState(''),[progress,setProgress]=useState({done:0,total:0}),[status,setStatus]=useState(''),[showMissing,setShowMissing]=useState(false),[onlyMissing,setOnlyMissing]=useState(true);
 const serial=useRef(0),working=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function refresh(){setChecking(true);try{const next=await loadImageIndex(true);if(alive.current)setIndex(next);}finally{if(alive.current)setChecking(false);}}
 useEffect(()=>{if(open)void refresh();},[open]);
 const has=(id:string)=>!!index.uploaded[id]||index.staticIds.has(id);
 const missing=items.filter(x=>!has(x.id)),assigned=rows.filter(r=>r.id&&r.result!=='saved');
 const duplicates=new Set(assigned.filter((r,i)=>assigned.some((p,j)=>j!==i&&p.id===r.id)).map(r=>r.id));
 const ready=assigned.filter(r=>!duplicates.has(r.id)&&(!has(r.id)||replace));
 const catalogOptions=useMemo(()=>items.slice().sort((a,b)=>a.id.localeCompare(b.id)),[items]);
 function exportMissing(){const lines=missing.map(a=>[a.id,a.name,a.rarity,a.category].map(v=>String(v).replace(/[\t\r\n]+/g,' ')).join('\t'));const blob=new Blob(['ART-ID\tНазвание\tРедкость\tКатегория\n'+lines.join('\n')],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='SIRA_MISSING_ART_IMAGES.txt';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function add(files:FileList|null,id?:string){if(!files||working.current)return;const valid=Array.from(files).filter(supported),next=valid.map(file=>({key:++serial.current,file,id:id||match(file,items)}));setRows(old=>[...old,...next].slice(0,300));setStatus(valid.length===files.length?'':(files.length-valid.length)+' файлов пропущено: неподдерживаемый тип или больше 25 МБ.');}
 async function upload(){
  if(working.current||!ready.length||!index.online)return;
  working.current=true;setBusy(true);setStatus('');setProgress({done:0,total:ready.length});
  let done=0,ok=0;const actual={...index.uploaded};
  try{
   for(const row of ready){
    if(!alive.current)break;
    try{const img=await encode(row.file);const r=await fetch(IMAGE_ENDPOINT+'?id='+encodeURIComponent(row.id),{method:'POST',credentials:'same-origin',headers:{'content-type':'image/webp','x-sira-art-image':'V109','x-sira-image-expected':actual[row.id]||'none'},body:img,signal:AbortSignal.timeout(30000)}),d=await r.json();if(!r.ok||d.ok!==true||d.id!==row.id||typeof d.sha!=='string'||!(/^[a-f0-9]{64}$/).test(d.sha))throw Error(messages[d.error]||'Загрузка не подтверждена.');
     actual[row.id]=d.sha;ok++;if(alive.current)setRows(old=>old.map(x=>x.key===row.key?{...x,result:'saved' as const,message:'Сохранено'}:x));
    }catch(e){if(alive.current)setRows(old=>old.map(x=>x.key===row.key?{...x,result:'error' as const,message:e instanceof Error?e.message:'Загрузка не подтверждена'}:x));}
    done++;if(alive.current){setIndex(old=>({...old,uploaded:{...actual}}));setProgress({done,total:ready.length});}
   }
   if(alive.current){setStatus('Загружено '+ok+' из '+ready.length+'. Остальные файлы можно исправить и повторить.');invalidateImages();await refresh();}
  }finally{working.current=false;if(alive.current)setBusy(false);}
 }
 return <details className="a109-panel" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Изображения артефактов{open&&!checking?' · '+(items.length-missing.length)+'/'+items.length:''}</summary>{open&&<div className="a109-body"><div className="a109-actions"><label className="a109-file">Выбрать изображения (несколько файлов)<input type="file" accept=".png,.jpg,.jpeg,.webp,.avif" multiple disabled={busy||!items.length} onChange={e=>{add(e.target.files);e.currentTarget.value='';}}/></label><button type="button" disabled={busy||checking} onClick={()=>void refresh()}>Обновить список</button></div><p>Файлы с ART-ID в имени назначаются автоматически. Остальным выбери артефакт из каталога. Изображения приводятся к квадрату без обрезки.</p>
 {checking?<p role="status">Проверяем изображения…</p>:!index.online?<p role="alert">Сервис хранения недоступен. Загрузка отключена до успешного чтения.</p>:<p><strong>{items.length-missing.length} из {items.length}</strong> с изображением · отсутствует {missing.length}</p>}
 <label className="a109-replace"><input type="checkbox" checked={replace} disabled={busy} onChange={e=>setReplace(e.target.checked)}/> Разрешить замену существующих картинок</label>
 {rows.length>0&&<><div className="a109-actions"><strong>К загрузке: {ready.length} из {rows.filter(x=>x.result!=='saved').length}</strong><button type="button" className="sirair-primary" disabled={busy||checking||!index.online||!ready.length} onClick={()=>void upload()}>{busy?'Загружаем…':'Загрузить ('+ready.length+')'}</button><button type="button" disabled={busy} onClick={()=>setRows(old=>old.filter(x=>x.result!=='saved'))}>Убрать сохранённые</button><button type="button" disabled={busy} onClick={()=>setRows([])}>Очистить список</button></div>
 <div className="a109-queue">{rows.map(row=><div key={row.key} className="a109-row"><LocalPreview file={row.file}/><div><strong>{row.file.name}</strong>{!row.id||row.editing?<select aria-label={'Артефакт для '+row.file.name} value={row.id} disabled={busy||row.result==='saved'} onChange={e=>setRows(old=>old.map(x=>x.key===row.key?{...x,id:e.target.value,result:undefined,message:undefined,editing:false}:x))}><option value="">Выбери артефакт</option>{catalogOptions.map(a=><option key={a.id} value={a.id}>{artifactAdminName(a.name,a.id)}</option>)}</select>:<div className="a109-actions"><span>{artifactAdminName(items.find(a=>a.id===row.id)?.name||'',row.id)}</span>{row.result!=='saved'&&<button type="button" disabled={busy} onClick={()=>setRows(old=>old.map(x=>x.key===row.key?{...x,editing:true}:x))}>Изменить</button>}</div>}<small>{row.message||(!row.id?'Не назначен':duplicates.has(row.id)?'Несколько файлов на один ART-ID':has(row.id)&&!replace?'Картинка уже есть; замена выключена':'Готово к загрузке')}</small></div><button type="button" disabled={busy} onClick={()=>setRows(old=>old.filter(x=>x.key!==row.key))}>Убрать</button></div>)}</div></>}
 {progress.total>0&&<div role="status" className="a109-progress"><progress value={progress.done} max={progress.total}/><small>{progress.done}/{progress.total}</small></div>}{status&&<p role="status">{status}</p>}
 <div className="a109-actions"><button type="button" disabled={busy||checking||!index.online||!missing.length} onClick={exportMissing}>Скачать список без изображений ({missing.length})</button><button type="button" onClick={()=>setShowMissing(v=>!v)}>{showMissing?'Скрыть каталог изображений':'Показать каталог изображений'}</button></div>{showMissing&&<><label className="a109-replace"><input type="checkbox" checked={onlyMissing} onChange={e=>setOnlyMissing(e.target.checked)}/> Только без изображения</label><input aria-label="Поиск по каталогу" placeholder="Название или ART-ID" value={filter} onChange={e=>setFilter(e.target.value)}/><div className="a109-catalog">{catalogOptions.filter(a=>(!onlyMissing||!has(a.id))&&normalize(a.id+' '+a.name).includes(normalize(filter))).map(a=>{const url=imageUrl(index,a.id);return <div key={a.id} className="a109-row">{url?<img className="a109-thumb" loading="lazy" src={url} alt=""/>:<div className="a109-thumb a109-empty">Нет</div>}<div><strong>{artifactAdminName(a.name,a.id)}</strong><small>{url?'Есть изображение':'Нет изображения'}</small></div><label className="a109-single">Выбрать<input type="file" accept=".png,.jpg,.jpeg,.webp,.avif" disabled={busy} onChange={e=>{add(e.target.files,a.id);e.currentTarget.value='';}}/></label></div>;})}</div></>}
 </div>}</details>;
}
