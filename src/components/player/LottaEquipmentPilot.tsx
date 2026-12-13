import React,{useEffect,useState} from 'react';
type Item={instanceId:string;name:string;category:string;equipped:boolean};
type Props={onChanged?:()=>void;eventView?:boolean};
export default function LottaEquipmentPilot({onChanged,eventView=false}:Props){
  const [items,setItems]=useState<Item[]>([]);
  const [locked,setLocked]=useState(false);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  async function request(operation:'read'|'equip'|'unequip',instanceId?:string){
    setBusy(true);setError('');
    try{
      const response=await fetch('/.netlify/functions/lotta-equipment-v49',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({characterId:'lotta-farren',operation,instanceId})});
      const out=await response.json();if(!response.ok||!out.ok)throw Error(out.error||'Не удалось обновить экипировку');
      setItems(Array.isArray(out.items)?out.items:[]);setLocked(!!out.locked);
      if(operation!=='read')onChanged?.();
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  useEffect(()=>{void request('read');},[]);
  return <section className="nero-panel" aria-label="Экипировка амулетов">
    <h3>{eventView?'Экипировка перед ивентом':'Экипировка амулетов'}</h3>
    <p>Проверка на Лотте. Тестовый амулет не даёт игровых бонусов.{eventView?' Надетый амулет автоматически включается в тестовый ивент при записи и перед началом.':''}</p>
    {error&&<p role="alert">{error}</p>}
    {locked&&<p>Ивент начался: экипировка зафиксирована.</p>}
    {items.map(item=><div key={item.instanceId} style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',margin:'10px 0'}}>
      <div style={{flex:1,minWidth:160}}><strong>{item.name}</strong><div>{item.category} · {item.equipped?'Надет':'В хранилище'}</div></div>
      <button type="button" className="nero-button" disabled={busy||locked||!!error} onClick={()=>void request(item.equipped?'unequip':'equip',item.instanceId)}>{item.equipped?'Снять':'Надеть'}</button>
    </div>)}
    {!busy&&!items.length&&!error&&<p>Нет тестового амулета.</p>}
    <button type="button" className="nero-button" disabled={busy} onClick={()=>void request('read')}>{busy?'Обновляем…':'Обновить'}</button>
  </section>;
}
