import React,{useEffect,useState} from 'react';
import './inventory-artifacts-v49.css';

type Purchase={id:string;sku:string;name:string;quantity:number;units:number};
type State={loading:boolean;error:boolean;items:Purchase[]};
const units:Record<string,number>={'artifact-weak':1,'artifact-medium':1,'artifact-strong':1,'mix-small':5,'mix-medium':10,'mix-large':20};
function valid(p:Purchase){return !!p&&typeof p.id==='string'&&typeof p.name==='string'&&Object.prototype.hasOwnProperty.call(units,p.sku)&&Number.isSafeInteger(p.quantity)&&p.quantity>0&&p.quantity<=99&&p.units===p.quantity*units[p.sku];}
export default function InventoryArtifactPurchases({characterId}:{characterId:string}){
 const [state,setState]=useState<State>({loading:true,error:false,items:[]});
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();let alive=true;
  setState({loading:true,error:false,items:[]});
  (async()=>{try{
    const r=await fetch('/.netlify/functions/shop-purchases',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
    const d=await r.json();
    if(!r.ok||d.ok!==true||d.linked!==true||d.characterId!==characterId||d.fulfillmentEnabled!==false||!Array.isArray(d.items)||!d.items.every(valid))throw Error();
    if(alive)setState({loading:false,error:false,items:d.items});
  }catch{if(alive)setState({loading:false,error:true,items:[]});}})();
  return()=>{alive=false;controller.abort();};
 },[characterId,revision]);
 return <section className="nero-panel sira-artifact-purchases" aria-label="Неоткрытые артефакты">
   <div className="sira-artifact-purchases-head"><h2>Неоткрытые артефакты</h2><button type="button" className="sira-artifact-refresh" disabled={state.loading} onClick={()=>setRevision(v=>v+1)}>Обновить</button></div>
   {state.loading?<p role="status">Загрузка…</p>:state.error?<p role="alert">Не удалось загрузить покупки. Попробуйте ещё раз.</p>:state.items.length===0?<p>У вас пока нет неоткрытых артефактов.</p>:<div className="sira-artifact-grid">{state.items.map(p=><article key={p.id} className="sira-artifact-entry"><div className="sira-artifact-seal" aria-hidden="true">✦</div><div><h3>{p.name}</h3><p>Куплено: {p.quantity} · Артефактов: {p.units}</p><small>Открытие пока недоступно</small></div></article>)}</div>}
 </section>;
}
