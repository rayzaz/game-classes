export type C8Op={id:string;type:'grant'|'spend'|'equip'|'unequip';catalogId:string;quantity:number};
export type C8Row={catalogId:string;name:string;slotKey:string|null;cell:string;quantity:number;confirmedQuantity:number;equipped:number;confirmedEquipped:number;equipCells:string[]};
export type C8Stock={testOnly:true;ack:number;operations:number;limit:number;items:C8Row[]};
export type C8View={ok:true;owner:'lotta-farren';originalOwned:number;originalEquipped:number;previousOperations:number;stock:C8Stock;sync:{pending:number;status:string;reason?:string|null}};
export const C8_SAFE_REJECTION=new Set(['C8_CATALOG_LIMIT','C8_NO_EQUIPMENT_SLOT','C8_INSUFFICIENT_AVAILABLE','C8_ROW_UNSAFE','C8_STORAGE_CELL','C8_NOT_EQUIPPED','C8_RESERVE_CLEANUP','C8_JOURNAL_FULL','C8_PILOT_NOT_READY','PILOT_LOCKED','C8_INVALID_OP','ADMIN_REQUIRED']);
export function newC8Op(type:C8Op['type'],catalogId:string,quantity:number):C8Op{return {id:'C8-'+crypto.randomUUID().replace(/-/g,''),type,catalogId,quantity};}
export async function callC8(op:C8Op|null):Promise<C8View>{const controller=new AbortController();const timeout=globalThis.setTimeout(()=>controller.abort(),35000);try{const r=await fetch('/.netlify/functions/lotta-stock-v495c8',{method:'POST',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'content-type':'application/json','x-sira-stock':'V495C8'},body:JSON.stringify({approval:'LOTTA_C8_TEST_ONLY',op})});const v=await r.json();if(!r.ok||v.ok!==true||v.owner!=='lotta-farren'||v.stock?.testOnly!==true||!Array.isArray(v.stock.items))throw Error(v.error||'C8_READ_FAILED');return v;}catch(e){if(controller.signal.aborted)throw Error('C8_CLIENT_TIMEOUT');throw e;}finally{globalThis.clearTimeout(timeout);}}
// Retry only explicit transient lock errors, keeping the exact original operation ID.
export async function callC8WithLockRetry(op:C8Op,onAttempt:(n:number)=>void=()=>{},send=callC8,pause=(ms:number)=>new Promise<void>(r=>globalThis.setTimeout(r,ms))):Promise<C8View>{
 for(let attempt=1;attempt<=3;attempt++){onAttempt(attempt);try{return await send(op);}catch(e){const code=e instanceof Error?e.message:String(e);if(attempt===3||!['C8_LOCK_BUSY','PILOT_BUSY'].includes(code))throw e;await pause(attempt*1500);}}
 throw Error('C8_RETRY_LIMIT');
}
// Single explicit, deterministic live test; never auto-start or discard history.
export async function runC8Smoke(onProgress:(v:C8View,line:string)=>void,isCancelled:()=>boolean=()=>false):Promise<C8View>{
 const need=(x:unknown,msg:string)=>{if(!x)throw Error(msg);};
 const baseline=(v:C8View)=>need(v.originalOwned===8&&v.originalEquipped===7&&v.previousOperations>=5,'C8_BASELINE_CHANGED');
 const wait=()=>new Promise<void>(r=>window.setTimeout(r,8000));
 let v=await callC8(null);baseline(v);need(v.stock.ack===0&&v.stock.operations===0&&v.stock.items.length===0&&v.sync.pending===0&&v.sync.status==='synced','C8_NOT_FRESH — не повторять цикл');
 const steps:[string,C8Op['type'],number,number,number][]=[['ART-0001','grant',1,1,0],['ART-0001','equip',1,1,1],['ART-0001','unequip',1,1,0],['ART-0001','spend',1,0,0],['ART-0213','grant',3,3,0],['ART-0213','spend',3,0,0]];let cell:string|null=null;
 for(let i=0;i<steps.length;i++){need(!isCancelled(),'C8_TEST_STOPPED');const [catalogId,type,quantity,expected,equipped]=steps[i],op:C8Op={id:'C8-495080'+String(i+1).padStart(26,'0'),type,catalogId,quantity};v=await callC8(op);baseline(v);need(v.stock.operations===i+1,'C8_UNEXPECTED_SEQUENCE');onProgress(v,`${i+1}/6 — ${catalogId} ${type}: ожидается подтверждение`);const deadline=Date.now()+240000;
  while(v.sync.pending||v.stock.ack!==i+1){need(!isCancelled(),'C8_TEST_STOPPED');need(v.sync.status!=='conflict'&&Date.now()<deadline,'C8_SYNC_STOP — не повторять цикл');await wait();need(!isCancelled(),'C8_TEST_STOPPED');v=await callC8(null);baseline(v);need(v.stock.operations===i+1,'C8_UNEXPECTED_SEQUENCE');onProgress(v,`${i+1}/6 — ${v.sync.status}`);}
  const x=v.stock.items.find(a=>a.catalogId===catalogId);need(v.sync.status==='synced'&&(x?.quantity||0)===expected&&(x?.confirmedQuantity||0)===expected&&(x?.equipped||0)===equipped&&(x?.confirmedEquipped||0)===equipped,'C8_MIRROR_MISMATCH');if(i===0)cell=x?.cell||null;if(i===4)need(cell&&x?.cell===cell,'C8_ROW_NOT_REUSED');onProgress(v,`${i+1}/6 — подтверждено таблицей`);
 }
 need(v.stock.ack===6&&v.stock.operations===6&&v.stock.items.length===0&&v.sync.pending===0,'C8_FINAL_MISMATCH');onProgress(v,'V495C8 LIVE PASS '+JSON.stringify({ack:v.stock.ack,originalOwned:v.originalOwned,originalEquipped:v.originalEquipped,previousOperations:v.previousOperations,items:v.stock.items,pending:v.sync.pending,status:v.sync.status,reusedCell:cell}));return v;
}
