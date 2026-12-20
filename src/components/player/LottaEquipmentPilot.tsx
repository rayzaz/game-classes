import LegacyArtifactRow from './LegacyArtifactRow';
import {StorageTabsV112} from './PlayerInventoryV112';
import {storageTabs,type StorageTab} from './inventory-view-v112';
import React,{useEffect,useRef,useState} from 'react';
import {ArtifactCard,ArtifactDescription,artifactDisplayName,ArtifactCatalogBrowser,loadArtifactCatalog,type ArtifactSummary} from './ArtifactCatalogV492';
import {callC8,newC8Op,C8_SAFE_REJECTION,type C8Stock,type C8Row,type C8Op} from './lotta-stock-c8-client';
type Stock={owned:number;equipped:number;reserved:number;available:number;testOnly:boolean};
type C7Stock={testOnly:true;items:{catalogId:string;name:string;quantity:number;confirmedQuantity:number}[]};
type StockTrial={catalogId:string;instanceId:string;name:string;testOnly:boolean;quantity:number;confirmedQuantity:number;step:number;ackCount:number;active:boolean};
type Item={instanceId:string;name:string;category:string;equipped:boolean;catalogId?:string|null;equippable?:boolean;artifact?:ArtifactSummary;stock?:Stock};
type Inventory={equipment:{headNeck:string[];torso:string[];shouldersArms:string[];belt:string[];back:string[];legsShoes:string[]};storage:{potions:string[];amulets:string[];securities:string[];miscellaneous:string[]}};
export type PilotEventItem={id:string;name:string;group:string;category:string;areaKey:string;displayName:string;availableQuantity:number;selectedQuantity:number;pilotArtifact:true};
type Props={onChanged?:(items:PilotEventItem[])=>void;eventView?:boolean;inventory?:Inventory;onOpenInventory?:()=>void};
const slots=[['headNeck','Голова и шея','🎩'],['torso','Торс','👕'],['shouldersArms','Плечи и руки','🧤'],['belt','Пояс','🪢'],['back','Спина','🧥'],['legsShoes','Ноги и обувь','🥾']] as const;
const PILOT_NAME='ТЕСТ V49 — не игровой амулет';
export default function LottaEquipmentPilot({onChanged,eventView=false,inventory,onOpenInventory}:Props){
  const [items,setItems]=useState<Item[]>([]);
  const [stockTrial,setStockTrial]=useState<StockTrial|null>(null);
  const [stockC7,setStockC7]=useState<C7Stock|null>(null);
  const [stockC8,setStockC8]=useState<C8Stock|null>(null),[catalog,setCatalog]=useState<ArtifactSummary[]>([]),[c8retry,setC8retry]=useState<C8Op|null>(null);
  const c8key='sira-c8-pending-lotta-player';
  const [detail,setDetail]=useState('');
  const [storageTab,setStorageTab]=useState<StorageTab>('amulets');
  const [loaded,setLoaded]=useState(false);
  const [locked,setLocked]=useState(false);
  const [busy,setBusy]=useState(true);
  const [pendingItem,setPendingItem]=useState<string|undefined>();
  const [error,setError]=useState('');
  const [sync,setSync]=useState<{pending:number;status:string}|null>(null);
  const pending=useRef(false);
  async function request(operation:'read'|'equip'|'unequip',instanceId?:string,fresh=false){
    if(pending.current)return;
    pending.current=true;setBusy(true);setPendingItem(instanceId);setError('');
    try{
      const response=await fetch('/.netlify/functions/lotta-equipment-v49',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({characterId:'lotta-farren',operation,instanceId,fresh})});
      const out=await response.json();if(!response.ok||!out.ok||!Array.isArray(out.items))throw Error(out.error||'Не удалось обновить экипировку');
      setItems(out.items);setStockC8(out.stockC8?.testOnly===true&&Array.isArray(out.stockC8.items)?out.stockC8:null);setStockC7(out.stockC7?.testOnly===true&&Array.isArray(out.stockC7.items)?out.stockC7:null);setStockTrial(out.stockTrial?.testOnly===true&&out.stockTrial.catalogId==='ART-0213'&&Number.isSafeInteger(out.stockTrial.quantity)&&out.stockTrial.quantity>=0&&out.stockTrial.quantity<=15?out.stockTrial:null);setLoaded(true);setLocked(!!out.locked);setSync(out.sync||null);
      if(eventView||operation!=='read'||fresh){
        if(!Array.isArray(out.eventItems))throw Error('Не получен обновлённый набор артефактов');
        onChanged?.(out.eventItems);
      }
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{pending.current=false;setBusy(false);setPendingItem(undefined);}
  }
  useEffect(()=>{void request('read');if(eventView)return;try{const raw=sessionStorage.getItem(c8key);if(raw)setC8retry(JSON.parse(raw));}catch{}let alive=true;loadArtifactCatalog().then(a=>{if(alive)setCatalog(a);},()=>{});return()=>{alive=false;};},[]);
  async function c8send(op:C8Op){if(pending.current||eventView)return;pending.current=true;setBusy(true);setError('');try{const v=await callC8(op);setStockC8(v.stock);setSync(v.sync);sessionStorage.removeItem(c8key);setC8retry(null);}catch(e){const code=e instanceof Error?e.message:String(e);setError(code);if(C8_SAFE_REJECTION.has(code)){sessionStorage.removeItem(c8key);setC8retry(null);}}finally{pending.current=false;setBusy(false);}}
  function c8action(type:'equip'|'unequip',id:string){if(busy||locked||c8retry||sync?.status!=='synced'||sync.pending)return;const op=newC8Op(type,id,1);try{sessionStorage.setItem(c8key,JSON.stringify(op));}catch{setError('ID запроса не сохранён — операция не отправлена.');return;}setC8retry(op);void c8send(op);}
  const c8items=stockC8?.items||[];
  const c8card=(x:C8Row,gear=false)=>{const a=catalog.find(a=>a.id===x.catalogId),controls=<><small>{gear?'Надето: '+x.equipped:'Во владении: '+x.quantity+' · Надето: '+x.equipped+' · Свободно: '+(x.quantity-x.equipped)}</small><small>Подтверждено: {gear?x.confirmedEquipped:x.confirmedQuantity}</small>{x.slotKey&&(gear?<button type="button" className="nero-button" disabled={busy||locked||!!c8retry||sync?.status!=='synced'||!!sync?.pending||x.equipped<1} onClick={()=>c8action('unequip',x.catalogId)}>Снять 1</button>:<button type="button" className="nero-button" disabled={busy||locked||!!c8retry||sync?.status!=='synced'||!!sync?.pending||x.quantity<=x.equipped} onClick={()=>c8action('equip',x.catalogId)}>Надеть 1</button>)}</>;return a?<ArtifactCard key={'c8-'+x.catalogId} item={a} test onOpen={()=>setDetail(a.id)}>{controls}</ArtifactCard>:<div className="nero-item" key={'c8-'+x.catalogId}><strong>{artifactDisplayName(x.name,x.catalogId)}</strong>{controls}</div>;};
  useEffect(()=>{if(!sync?.pending)return;const id=window.setInterval(()=>{if(!pending.current)void request('read');},15000);return ()=>window.clearInterval(id);},[sync?.pending]);
  // Event view is strictly read-only; the cabinet owns all mutations.
  const action=(item:Item)=>item.equippable===false?<small>Не экипируется</small>:<button type="button" className="nero-button" disabled={busy||locked||stockTrial?.active||!!sync?.pending||!!error||sync?.status==='conflict'} onClick={()=>void request(item.equipped?'unequip':'equip',item.instanceId)}>{pendingItem===item.instanceId?(item.equipped?'Снимаем…':'Надеваем…'):(item.equipped?'Снять':'Надеть')}</button>;
  // Display only server-provided counts; old deployments need no fallback guesses.
  const stockLabel=(item:Item)=>item.stock?.testOnly===true&&item.stock.owned===1&&item.stock.equipped===Number(item.equipped)&&item.stock.reserved===0&&item.stock.available===1-Number(item.equipped)
    ? <small>Во владении: {item.stock.owned} · Надето: {item.stock.equipped} · Свободно: {item.stock.available}</small>:null;
  const completeStock=loaded&&items.every(i=>i.stock?.testOnly===true&&i.stock.owned===1&&i.stock.equipped===Number(i.equipped)&&i.stock.reserved===0&&i.stock.available===1-Number(i.equipped));
  const c7total=stockC7?.items.reduce((n,x)=>n+x.quantity,0)||0;
  const c8total=c8items.reduce((n,x)=>n+x.quantity,0),c8equipped=c8items.reduce((n,x)=>n+x.equipped,0);
  const totals=completeStock?items.reduce((a,i)=>({owned:a.owned+i.stock!.owned,equipped:a.equipped+i.stock!.equipped,available:a.available+i.stock!.available}),{owned:(stockTrial?.quantity||0)+c7total+c8total,equipped:c8equipped,available:(stockTrial?.quantity||0)+c7total+c8total-c8equipped}):null;
  const managed=(item:Item,storage=false)=>{
    const entry=item.artifact;
    if(entry)return <ArtifactCard key={item.instanceId} item={entry} test onOpen={()=>setDetail(entry.id)}><small>{item.equipped?'Надет':'В хранилище'}</small>{storage&&stockLabel(item)}{storage&&item.equipped?null:action(item)}</ArtifactCard>;
    return <div className="nero-item" key={item.instanceId} style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
    <div style={{flex:1,minWidth:125}}><strong>{item.name}</strong><div>{item.equipped?'Надет':'В хранилище'}</div></div>
    {storage&&stockLabel(item)}{storage&&item.equipped?null:action(item)}
  </div>;};
  const legacy=(values:string[]|undefined)=>(values||[]).filter(v=>!loaded||(v!==PILOT_NAME&&!/^ТЕСТ V49 — ART-\d{4}$/.test(v)&&!/^ТЕСТ V49 — ART-0213 [0-9]+ шт$/.test(v)&&!/^ТЕСТ V49 C7 — ART-[0-9]{4} [0-9]+ шт$/.test(v)&&!(stockC8&&stockC8.operations>0&&v.startsWith('ТЕСТ V49 C8 — ')))).map((v,i)=><div className="nero-item" key={'legacy-'+i}><LegacyArtifactRow raw={v}/></div>);
  if(eventView)return <section className="nero-panel" aria-label="Текущая экипировка">
    <h3>Текущая экипировка</h3>
    <p>Надетые тестовые артефакты автоматически учитываются на тестовых ивентах. После старта действует зафиксированный набор в карточке ивента.</p>
    {error&&<p role="alert">{error}</p>}
    {sync?.status==='conflict'?<p role="alert">Конфликт синхронизации с таблицей. Требуется проверка администратора.</p>:sync?.pending?<p role="status">Синхронизация с таблицей: {sync.pending}.</p>:sync?<small>Синхронизировано с таблицей.</small>:null}
    {locked&&<p>Ивент начался: экипировка зафиксирована.</p>}
    <div className="nero-inventory-grid">{slots.map(([key,category,icon])=>{
      const current=items.filter(i=>i.category===category&&i.equipped);
      return <article className="nero-inventory-card" key={key}><div className="nero-inventory-title"><span>{icon}</span><span>{category}</span></div>
        {current.length?current.map(i=><div className="nero-item" key={i.instanceId}>{i.artifact?.name||i.name}</div>):<div className="nero-empty">{!loaded?(error?'Не загружено':'Загрузка…'):'Пусто'}</div>}
      </article>;
    })}</div>
    {onOpenInventory&&<button type="button" className="nero-button" onClick={onOpenInventory}>Открыть инвентарь</button>}
    <button type="button" className="nero-button" disabled={busy} onClick={()=>void request('read')}>{busy?'Обновляем…':'Обновить'}</button>
  </section>;
  return <>
    <section className="nero-panel" aria-label="Экипировка персонажа">
      <h3>Экипировка персонажа</h3>
      <p>Пилот Лотты: тестовые артефакты не дают бонусов.</p>
      {totals&&<p aria-label="Количество тестовых артефактов">Во владении: {totals.owned} · Надето: {totals.equipped} · Свободно от экипировки: {totals.available}</p>}
      {stockTrial?.active&&<p role="status">Тест количества: экипировка временно зафиксирована.</p>}
      {pendingItem&&<p role="status">Сохраняем экипировку на сервере…</p>}
      {c8retry&&<p>Запрос {c8retry.id} сохранён. <button type="button" className="nero-button" disabled={busy} onClick={()=>void c8send(c8retry)}>Повторить тот же запрос</button></p>}
      {sync?.status==='conflict'?<p role="alert">Конфликт синхронизации с таблицей. Изменения сохранены на сервере; требуется проверка администратора.</p>:sync?.pending?<p role="status">Сохранено на сервере. {sync.status==='retry'?'Повторяем синхронизацию':'Синхронизация с таблицей'}: {sync.pending}.</p>:sync?<small>Синхронизировано с таблицей.</small>:null}
      {error&&<p role="alert">{error}</p>}
      {locked&&<p>Ивент начался: экипировка зафиксирована.</p>}
      <div className="nero-inventory-grid">{slots.map(([key,category,icon])=>{
        const existing=legacy(inventory?.equipment[key]);
        const current=items.filter(i=>i.category===category&&i.equipped);
        return <article className="nero-inventory-card" key={key}><div className="nero-inventory-title"><span>{icon}</span><span>{category}</span></div>
          {existing.length+current.length+c8items.filter(x=>x.slotKey==='equipment.'+key&&(x.equipped>0||x.confirmedEquipped>0)).length===0?<div className="nero-empty">{busy&&!loaded?'Загрузка…':'Пусто'}</div>:null}
          {existing}<div className="sira492-grid">{current.map(i=>managed(i))}{c8items.filter(x=>x.slotKey==='equipment.'+key&&(x.equipped>0||x.confirmedEquipped>0)).map(x=>c8card(x,true))}</div>
        </article>;
      })}</div>
      <button type="button" className="nero-button" disabled={busy} onClick={()=>void request('read',undefined,true)}>{busy?'Обновляем…':'Обновить'}</button>
    </section>
    {inventory&&<section className="nero-panel"><h3>Хранилище</h3><StorageTabsV112 value={storageTab} onChange={setStorageTab}/><div className="sira112-storage">
      {storageTabs.filter(([key])=>key===storageTab).map(([key,title,icon])=>{
        const existing=key==='amulets'?legacy(inventory.storage[key]):(inventory.storage[key]||[]).map((v,i)=><div className="nero-item" key={i}>{v}</div>);
        const owned=key==='amulets'?items:[];
        return <article className="nero-inventory-card" key={key}><div className="nero-inventory-title"><span>{icon}</span><span>{title}</span></div>
          {existing}{key==='amulets'&&<div className="sira492-grid">{owned.map(i=>managed(i,true))}{c8items.map(x=>c8card(x))}{stockC7?.items.filter(x=>x.quantity>0||x.confirmedQuantity>0).map(x=><div className="nero-item" key={x.catalogId}><strong>{x.name} — тест</strong><div>Количество: {x.quantity} · Подтверждено: {x.confirmedQuantity}</div><small>Без игровых эффектов</small></div>)}{stockTrial&&stockTrial.quantity>0&&<div className="nero-item"><strong>Сфера торнадо — тестовый стек</strong><div>Количество: {stockTrial.quantity} · Подтверждено в таблице: {stockTrial.confirmedQuantity}</div><small>Без игровых эффектов, не участвует в ивентах.</small></div>}</div>}
          {existing.length+owned.length+(key==='amulets'?c8items.length+(stockC7?.items.filter(x=>x.quantity>0||x.confirmedQuantity>0).length||0)+(stockTrial?.quantity?1:0):0)===0&&<div className="nero-empty">Пусто</div>}
        </article>;
      })}
    </div></section>}
    {detail&&<ArtifactDescription id={detail} onClose={()=>setDetail('')}/>}
    {inventory&&<ArtifactCatalogBrowser/>}
  </>;
}
