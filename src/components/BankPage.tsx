import React, {useCallback, useEffect, useMemo, useState, useRef} from 'react';
import type {LoginUser} from './Portal';
import './bank.css';
import './bank-b3.css';
import './bank-v48.css';
import BankEveningReports from './BankEveningReports';

type StarAccount = {
  characterId: string;
  name: string;
  stars: number;
  version: number;
};
type StarsResponse = {
  ok: boolean;
  available?: boolean;
  stale?: boolean;
  readOnly?: boolean;
  count?: number;
  canManageBank?: boolean;
  accounts?: StarAccount[];
  ownAccount?: StarAccount | null;
  error?: string;
};
type Props = {user: LoginUser; onBack: () => void};
const API = '/.netlify/functions/bank-stars-v2';
const formatStars = (value: number) => `${new Intl.NumberFormat('ru-RU').format(value)} ⭐`;
const TRANSACTION_API = '/.netlify/functions/bank-stars-operation-v3';
export default function BankPage({onBack}: Props) {
  const [accounts, setAccounts] = useState<StarAccount[]>([]);
  const [mine, setMine] = useState<StarAccount | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [page,setPage]=useState(0);
  const formRef=useRef<HTMLElement|null>(null);
  const [selectedId,setSelectedId]=useState('');
  const [opKind,setOpKind]=useState<'credit'|'debit'>('credit');
  const [amount,setAmount]=useState('');
  const [postUrl,setPostUrl]=useState('');
  const [reason,setReason]=useState('');
  const [actionBusy,setActionBusy]=useState(false);
  const [actionMessage,setActionMessage]=useState('');
  // Reuse the same id for retries after an uncertain network result.
  const pendingId=useRef('');
  const invalidateRequest=()=>{pendingId.current='';setActionMessage('');};
  const submitOperation=async (event:React.FormEvent)=>{
    event.preventDefault();
    if(!canManage || actionBusy || !selectedId) return;
    const qty=Number(amount);
    if(!Number.isSafeInteger(qty)||qty<1||qty>1000000){setActionMessage('Укажи целое количество от 1 до 1 000 000.');return;}
    if(!reason.trim()&&!postUrl.trim()){setActionMessage('Нужна ссылка на пост или причина операции.');return;}
    if(!pendingId.current) pendingId.current=crypto.randomUUID();
    setActionBusy(true);setActionMessage('');
    try {
      const response=await fetch(TRANSACTION_API,{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({characterId:selectedId,action:opKind,amount:qty,
          postUrl:postUrl.trim(),reason:reason.trim(),requestId:pendingId.current})});
      const result=await response.json();
      if(!response.ok || result.ok!==true) throw new Error(result.error||`Ошибка HTTP ${response.status}`);
      setActionMessage(`${result.status==='duplicate'?'Повтор подтверждён':'Операция выполнена'}: ${
        result.balanceAfter.toLocaleString('ru-RU')} ⭐. Баланс обновится автоматически.`);
      pendingId.current='';setAmount('');setPostUrl('');setReason('');
      // Snapshot read may be older until the next minute worker run.
    } catch(err) {setActionMessage((err instanceof Error?err.message:String(err))+
      ' Для безопасного повтора оставь поля без изменений.');}
    finally {setActionBusy(false);}
  };
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch(`${API}?t=${Date.now()}`,
        {method:'GET',cache:'no-store',credentials:'same-origin'});
      const data = await response.json() as StarsResponse;
      if (!response.ok || data.ok !== true) {
        throw new Error(data.error || 'Не удалось загрузить звёзды');
      }
      if (!data.available) {
        throw new Error(data.stale
          ? 'Баланс временно недоступен. Попробуйте обновить позже.'
          : 'Банк временно недоступен.');
      }
      const manager = data.canManageBank === true;
      setCanManage(manager);
      // Privileged rosters must come from the server. An ordinary player never
      // gets to choose a characterId in the URL or in a request body.
      setAccounts(manager && Array.isArray(data.accounts) ? data.accounts : []);
      setMine(data.ownAccount || null);
      setTotalCount(manager ? data.count || 0 : 0);
      setError('');
    } catch (err) {
      // Fail closed after logout, expiry or a revoked banker permission.
      setCanManage(false);
      setAccounts([]);
      setMine(null);
      setTotalCount(0);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {void load(true);}, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const visibleAccounts = useMemo(() => {
    if (!canManage) return [];
    const search = query.trim().toLocaleLowerCase('ru');
    return accounts.filter(account => !search ||
      `${account.name} ${account.characterId}`.toLocaleLowerCase('ru').includes(search));
  }, [accounts, canManage, query]);

  const pageSize=8;
  const pageCount=Math.max(1,Math.ceil(visibleAccounts.length/pageSize));
  const safePage=Math.min(page,pageCount-1);
  const pageAccounts=visibleAccounts.slice(safePage*pageSize,(safePage+1)*pageSize);
  const selected=canManage ? accounts.find(account=>account.characterId===selectedId) : undefined;
  const qty=Number(amount);
  const validQty=Number.isSafeInteger(qty)&&qty>=1&&qty<=1000000;
  const chooseAccount=(id:string)=>{
    if(actionBusy) return;
    if(id!==selectedId){setSelectedId(id);invalidateRequest();}
    if(window.matchMedia('(max-width: 760px)').matches) formRef.current?.scrollIntoView({block:'start',behavior:'smooth'});
  };

  return (
    <main className="star-bank-root star-bank-v48">
      <div className="star-bank-shell">
        <header className="star-bank-topbar">
          <div><h1>Банк звёзд</h1></div>
          <div className="star-bank-topbar-actions">
            <button type="button" className="star-bank-secondary-button" onClick={onBack}>← На главную</button>
          </div>
        </header>
        {error ? <div className="star-bank-message star-bank-message-error bank48-error" role="alert"><span>{error}</span><button type="button" className="star-bank-secondary-button" onClick={()=>void load()} disabled={loading}>Повторить</button></div> : null}
        {loading&&!mine&&!canManage ? <div className="star-bank-empty" role="status">Загрузка…</div> : null}
        {!loading&&!error&&!canManage ? (
          <section className="bank48-own" aria-label="Ваш счёт">
            <div className="bank48-own-mark" aria-hidden="true">★</div>
            <div className="bank48-own-copy"><span>Ваш баланс</span><strong>{mine ? formatStars(mine.stars) : '—'}</strong>
              <small>{mine ? mine.name : 'Счёт пока не привязан.'}</small></div>
            <button type="button" className="star-bank-secondary-button" onClick={()=>void load()} disabled={loading}>Обновить</button>
          </section>
        ) : null}
        {canManage ? (
          <>
            {mine ? <section className="bank48-own bank48-own-compact" aria-label="Ваш счёт">
              <div className="bank48-own-copy"><span>Ваш баланс · {mine.name}</span><strong>{formatStars(mine.stars)}</strong></div>
            </section> : null}
            <BankEveningReports accounts={accounts}/>
            <div className="bank48-workspace">
              <section className="bank48-panel bank48-accounts" aria-label="Счета звёзд">
                <div className="bank48-panel-head"><h2>Счета <span className="bank48-count">{totalCount}</span></h2>
                  <button type="button" className="star-bank-secondary-button" onClick={()=>void load()} disabled={loading}>Обновить</button></div>
                <input className="bank48-input bank48-search" type="search" aria-label="Поиск персонажа" placeholder="Поиск персонажа" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
                <div className="bank48-list">
                  {pageAccounts.map(account=>(<button key={account.characterId} type="button" disabled={actionBusy}
                    className={`bank48-account${selectedId===account.characterId?' is-selected':''}`} aria-pressed={selectedId===account.characterId}
                    onClick={()=>chooseAccount(account.characterId)}>
                    <span className="bank48-account-name">{account.name}</span><strong>{formatStars(account.stars)}</strong><span aria-hidden="true" className="bank48-chevron">›</span>
                  </button>))}
                  {!pageAccounts.length ? <div className="star-bank-empty">{loading?'Загрузка…':'Счета не найдены.'}</div> : null}
                </div>
                <div className="bank48-pagination">
                  <span>{visibleAccounts.length ? `${safePage*pageSize+1}–${Math.min((safePage+1)*pageSize,visibleAccounts.length)} из ${visibleAccounts.length}` : '0 счетов'}</span>
                  <div><button type="button" className="star-bank-secondary-button" aria-label="Предыдущая страница" disabled={safePage===0} onClick={()=>setPage(safePage-1)}>←</button>
                    <button type="button" className="star-bank-secondary-button" aria-label="Следующая страница" disabled={safePage+1>=pageCount} onClick={()=>setPage(safePage+1)}>→</button></div>
                </div>
              </section>
              <section className="bank48-panel bank48-operation" ref={formRef} aria-label="Операция со звёздами">
                <div className="bank48-panel-head"><h2>Операция</h2></div>
                {selected ? <div className="bank48-selected"><span>{selected.name}</span><strong>{formatStars(selected.stars)}</strong></div> : <div className="bank48-select-hint">Выберите персонажа из списка счетов.</div>}
                <form onSubmit={submitOperation}>
                  <fieldset disabled={actionBusy||!selected} className="bank48-fields">
                    <div className="bank48-kind" role="group" aria-label="Действие">
                      <button type="button" aria-pressed={opKind==='credit'} className={opKind==='credit'?'is-active':''} onClick={()=>{if(opKind!=='credit'){setOpKind('credit');invalidateRequest();}}}>+ Начислить</button>
                      <button type="button" aria-pressed={opKind==='debit'} className={opKind==='debit'?'is-active is-debit':''} onClick={()=>{if(opKind!=='debit'){setOpKind('debit');invalidateRequest();}}}>− Списать</button>
                    </div>
                    <label>Количество звёзд<input className="bank48-input" type="number" min="1" max="1000000" step="1" required value={amount} placeholder="0" onChange={e=>{setAmount(e.target.value);invalidateRequest();}}/></label>
                    <label>Ссылка на пост<input className="bank48-input" type="url" placeholder="https://vk.com/wall…" value={postUrl} onChange={e=>{setPostUrl(e.target.value);invalidateRequest();}}/></label>
                    <label>Причина<input className="bank48-input" type="text" maxLength={180} placeholder="Например, награда за интерактив" value={reason} onChange={e=>{setReason(e.target.value);invalidateRequest();}}/></label>
                    <small className="bank48-hint">Укажите ссылку или причину.</small>
                    <button type="submit" className={`bank48-submit${opKind==='debit'?' is-debit':''}`} disabled={actionBusy||!selected||!validQty||(!reason.trim()&&!postUrl.trim())}>
                      {actionBusy?'Отправка…':opKind==='credit'?'Начислить звёзды':'Списать звёзды'}
                    </button>
                  </fieldset>
                </form>
                {actionMessage ? <p className="bank48-result" role="status">{actionMessage}</p> : null}
              </section>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}
