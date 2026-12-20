import React,{useMemo,useState} from 'react';
import {ArtifactCard,ArtifactImage,artifactDisplayName,artifactDisplayText,type ArtifactSummary} from './ArtifactCatalogV492';
import LegacyArtifactRow from './LegacyArtifactRow';
import {resolveArtifactRow} from './artifact-row-v110.mjs';
import type {C8Row,C8Op} from './lotta-stock-c8-client';
import {equipmentSlots,storageTabs,legacyOnly,managedMirrorNames,equipmentRows,filterManaged,searchNorm,type InventoryV112,type StorageTab} from './inventory-view-v112';
import './player-inventory-v112.css';
export function StorageTabsV112({value,onChange}:{value:StorageTab;onChange:(k:StorageTab)=>void}){
 return <div className="sira112-tabs" role="group" aria-label="Категории хранилища">{storageTabs.map(([key,label,icon])=><button type="button" className="nero-button" key={key} aria-pressed={key===value} onClick={()=>onChange(key)}><span aria-hidden="true">{icon}</span> {label}</button>)}</div>;
}
type Props={inventory:InventoryV112;rows:C8Row[];catalog:ArtifactSummary[];enabled:boolean;submit:(type:C8Op['type'],id:string,q:number)=>void;onDetail:(id:string)=>void};
export default function PlayerInventoryV112({inventory,rows,catalog,enabled,submit,onDetail}:Props){
 const [tab,setTab]=useState<StorageTab>('amulets'),[q,setQ]=useState(''),[filter,setFilter]=useState('all'),[limit,setLimit]=useState(30);
 const names=useMemo(()=>managedMirrorNames(rows),[rows]),index=useMemo(()=>new Map(catalog.map(x=>[x.id,x])),[catalog]);
 const legacy=legacyOnly(inventory.storage[tab],tab==='amulets'?names:new Set<string>()),search=searchNorm(q);
 const legacyShown=legacy.filter(s=>searchNorm(s).includes(search));
 const managed=tab==='amulets'?filterManaged(rows,filter,q,x=>{const a=index.get(x.catalogId);return (a?.rarity||'')+' '+(a?.category||'')}):[];
 const old=tab==='amulets'&&filter!=='all'?[]:legacyShown;
 const total=managed.length+old.length;
 const action=(x:C8Row,type:'equip'|'unequip')=><button type="button" className="nero-button" disabled={!enabled||(type==='equip'?x.quantity<=x.equipped:x.equipped<1)} onClick={()=>submit(type,x.catalogId,1)}>{type==='equip'?'Надеть':'Снять'}</button>;
 return <>
 <div className="sira112-equipment"><div className="sira110-inventory-head"><h3>Экипировка</h3></div><div className="nero-inventory-grid">{equipmentSlots.map(([key,label,icon])=>{
  const current=equipmentRows(rows,key),existing=legacyOnly(inventory.equipment[key],names);
  return <article className="nero-inventory-card" key={key}><div className="nero-inventory-title"><span>{icon}</span><span>{label}</span></div>
   {current.length+existing.length===0&&<div className="nero-empty">Пусто</div>}
   {current.map(x=><div key={x.catalogId} className="nero-item sira112-equipped">
    <button type="button" className="sira112-equipped-info" onClick={()=>onDetail(x.catalogId)} aria-label={'Описание: '+artifactDisplayName(x.name,x.catalogId)}><div className="sira112-equipped-image"><ArtifactImage id={x.catalogId}/></div><span><strong>{artifactDisplayName(x.name,x.catalogId)}</strong><small>Надето: {x.equipped} шт.</small>{x.equipped!==x.confirmedEquipped&&<small>Ожидает таблицу</small>}</span></button>
    {action(x,'unequip')}
   </div>)}
   {existing.map((raw,i)=><div className="nero-item" key={'old-'+i}><LegacyArtifactRow raw={raw}/></div>)}
  </article>
 })}</div></div>
 <div className="sira112-storage"><h3>Хранилище</h3><StorageTabsV112 value={tab} onChange={k=>{setTab(k);setQ('');setFilter('all');setLimit(30);}}/>
 <div className="sira110-inventory-controls"><input aria-label="Поиск в хранилище" placeholder={tab==='amulets'?'Название, редкость, слот':'Поиск по названию'} value={q} onChange={e=>{setQ(e.target.value);setLimit(30);}}/>{tab==='amulets'&&<select aria-label="Фильтр экипировки" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(30);}}><option value="all">Все предметы</option><option value="equipped">Надетые</option><option value="available">Свободные</option></select>}</div>
 {total===0?<div className="nero-empty">{q?'Ничего не найдено':'Пусто'}</div>:<div className={tab==='amulets'?'sira110-stock-grid':'sira112-text-grid'}>
  {managed.slice(0,limit).map(x=>{
   const item:ArtifactSummary=index.get(x.catalogId)||{id:x.catalogId,name:x.name,rarity:'',category:'',slotKey:x.slotKey,mechanicsStatus:'',activeDrop:false};
   return <ArtifactCard key={x.catalogId} item={item} onOpen={()=>onDetail(x.catalogId)}><div className="sira110-stock-counts"><span>Всего <b>{x.quantity}</b></span><span>Надето <b>{x.equipped}</b></span></div>{x.quantity!==x.confirmedQuantity||x.equipped!==x.confirmedEquipped?<small>Ожидает таблицу</small>:null}{x.slotKey&&<div className="sira110-stock-actions">{action(x,'equip')}{x.equipped>0&&action(x,'unequip')}</div>}</ArtifactCard>
  })}
  {old.slice(0,Math.max(0,limit-managed.length)).map((raw,i)=>{
   const match=tab==='amulets'?resolveArtifactRow(raw,catalog):null;
   if(match?.item)return <ArtifactCard key={'legacy-'+i+'-'+raw} item={match.item} onOpen={()=>onDetail(match.id)}><div className="sira110-stock-counts"><span>Количество <b>{match.quantity??1}</b></span></div>{searchNorm(match.title)!==searchNorm(match.item.name)&&<small>{match.title}</small>}<small>Старый предмет · пока без действий</small></ArtifactCard>;
   return <article className="nero-item sira112-text-item" key={'legacy-'+i+'-'+raw}>{tab==='amulets'?artifactDisplayText(raw):raw}{tab==='amulets'&&<small>Старый предмет · пока без действий</small>}</article>
  })}
 </div>}
 {total>limit&&<button type="button" className="nero-button" onClick={()=>setLimit(n=>n+30)}>Показать ещё ({total-limit})</button>}</div>
 </>;
}
