import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './bank.css';
import './star-shop-v49.css';

type Category='supplies'|'pets'|'services'|'artifacts'|'sets';
type Item={id:string;name:string;price:number;category:Category;quantity:number;kind:'fixed'|'service'|'random'|'wheel';description:string};
type Catalog={ok:boolean;catalogVersion:string;items:Item[];account:{name:string;stars:number}|null;balanceStatus:string;checkoutEnabled:false;error?:string};
const categories:{id:Category;name:string;mark:string}[]=[{id:'supplies',name:'Предметы',mark:'✧'},{id:'pets',name:'Питомцы',mark:'♧'},{id:'services',name:'Услуги и библиотека',mark:'◇'},{id:'artifacts',name:'Артефакты',mark:'✦'},{id:'sets',name:'Солянки',mark:'❖'}];
const fmt=(n:number)=>new Intl.NumberFormat('ru-RU').format(n)+' ⭐';
export default function StarShopPage({onBack}:{onBack:()=>void}){
 const [data,setData]=useState<Catalog|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[filter,setFilter]=useState<Category|'all'>('all');
 const [cart,setCart]=useState<Record<string,number>>({});
 const [quoteBusy,setQuoteBusy]=useState(false),[quoteStatus,setQuoteStatus]=useState('');
 const seq=useRef(0);
 const load=useCallback(async()=>{
  const n=++seq.current;setLoading(true);setError('');
  try{const r=await fetch('/.netlify/functions/shop-catalog',{method:'GET',cache:'no-store',credentials:'same-origin'});const d=await r.json() as Catalog;
   if(!r.ok||!d.ok||!Array.isArray(d.items)||d.checkoutEnabled!==false)throw Error(d.error||'Не удалось загрузить каталог');
   if(n===seq.current)setData(d);
  }catch{if(n===seq.current){setError('Не удалось загрузить каталог. Попробуйте обновить страницу.');setData(null);}}
  finally{if(n===seq.current)setLoading(false);}
 },[]);
 useEffect(()=>{void load();return()=>{seq.current++;};},[load]);
 const lines=useMemo(()=>(data?.items||[]).filter(i=>(cart[i.id]||0)>0).map(i=>({item:i,count:cart[i.id]})),[data,cart]);
 const total=lines.reduce((s,l)=>s+l.item.price*l.count,0),draws=lines.reduce((s,l)=>s+(l.item.kind==='wheel'?l.item.quantity*l.count:0),0);
 const change=(id:string,delta:number)=>setCart(old=>{const next={...old},v=Math.min(99,Math.max(0,(old[id]||0)+delta));if(v)next[id]=v;else delete next[id];return next;});
 const count=lines.reduce((s,l)=>s+l.count,0);
 useEffect(()=>{setQuoteStatus('');},[cart,data?.catalogVersion]);
 async function checkCart(){if(!data||quoteBusy||!lines.length||lines.some(l=>l.item.kind!=='wheel'))return;setQuoteBusy(true);setQuoteStatus('');try{const r=await fetch('/.netlify/functions/shop-quote',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({catalogVersion:data.catalogVersion,requestId:crypto.randomUUID(),items:lines.map(l=>({id:l.item.id,quantity:l.count}))})});const d=await r.json();if(!r.ok||d.ok!==true||d.readOnly!==true||d.checkoutEnabled!==false||d.total!==total||d.artifactDraws!==draws)throw Error('Расчёт не подтверждён');setQuoteStatus('Сервер подтвердил: '+fmt(d.total)+' · '+d.artifactDraws+' артефактов. Списаний нет.');}catch{setQuoteStatus('Расчёт не подтверждён. Обнови каталог.');}finally{setQuoteBusy(false);}}

 return <main className="star-bank-root shop49"><div className="star-bank-shell shop49-shell">
  <header className="shop49-head"><div><h1>Магазин звёзд</h1><p>Паки артефактов и будущие товары. Покупки ещё выключены.</p></div><button className="star-bank-secondary-button" type="button" onClick={onBack}>← На главную</button></header>
  <section className="shop49-balance"><div><span>Ваш баланс</span><strong>{data?.account?fmt(data.account.stars):'—'}</strong><small>{data?.account?.name||(data?.balanceStatus==='unlinked'?'Нет привязанного счёта':data?.balanceStatus==='stale'?'Баланс ожидает обновления':'Баланс недоступен')}</small></div><button className="star-bank-secondary-button" type="button" onClick={()=>void load()} disabled={loading||quoteBusy}>Обновить</button></section>
  {error&&<div className="shop49-error" role="alert">{error}</div>}{loading&&!data&&<p role="status">Загрузка каталога…</p>}
  {data&&<><nav className="shop49-filters" aria-label="Категории товаров"><button type="button" aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>Все товары</button>{categories.map(c=><button type="button" key={c.id} aria-pressed={filter===c.id} onClick={()=>setFilter(c.id)}>{c.name}</button>)}</nav>
  <div className="shop49-layout"><div className="shop49-catalog">{categories.filter(c=>filter==='all'||filter===c.id).map(c=><section key={c.id} aria-labelledby={'shop49-'+c.id}><h2 id={'shop49-'+c.id}>{c.name}</h2><div className="shop49-grid">{data.items.filter(i=>i.category===c.id).map(i=><article className="shop49-item" key={i.id}><div className={'shop49-mark shop49-mark-'+c.id} aria-hidden="true">{c.mark}</div><h3>{i.name}</h3><p>{i.description}</p><div className="shop49-item-bottom"><strong>{fmt(i.price)}</strong><button type="button" className="shop49-add" disabled={quoteBusy||i.kind!=='wheel'||(cart[i.id]||0)>=99} onClick={()=>change(i.id,1)}>{i.kind!=='wheel'?'Пока закрыто':cart[i.id]?`В корзине: ${cart[i.id]} +`:'В корзину'}</button></div></article>)}</div></section>)}</div>
  <aside className="shop49-cart" aria-label="Корзина"><div className="shop49-cart-head"><h2>Корзина <small>{count}</small></h2>{count>0&&<button type="button" disabled={quoteBusy} onClick={()=>setCart({})} className="shop49-clear">Очистить</button>}</div>{!lines.length&&<p className="shop49-muted">Выберите товары из каталога.</p>}{lines.map(({item,count})=><div className="shop49-line" key={item.id}><strong>{item.name}</strong><div><div className="shop49-qty"><button type="button" aria-label={'Уменьшить количество: '+item.name} disabled={quoteBusy} onClick={()=>change(item.id,-1)}>−</button><span>{count}</span><button type="button" aria-label={'Увеличить количество: '+item.name} disabled={quoteBusy||count>=99} onClick={()=>change(item.id,1)}>+</button></div><span>{fmt(item.price*count)}</span></div></div>)}<div className="shop49-total"><span>Итого</span><strong>{fmt(total)}</strong></div>{draws>0&&<p className="shop49-muted">Выпадений артефактов: {draws}</p>}{data.account&&total>data.account.stars&&<p className="shop49-error">Недостаточно Звёзд для этой корзины.</p>}<button type="button" className="shop49-checkout" disabled={quoteBusy||!lines.length} onClick={()=>void checkCart()}>{quoteBusy?'Проверяем…':'Проверить корзину'}</button>{quoteStatus&&<p role="status">{quoteStatus}</p>}<small className="shop49-muted">Корзина — предварительный расчёт. Звёзды не списываются: сначала утверждаются правила выпадений.</small></aside></div></>}
 </div></main>;
}
