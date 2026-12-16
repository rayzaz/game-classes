import {createHash} from 'node:crypto';
import {C8_SPEC,C8_SLOTS} from './_lotta-stock-v495c8.mjs';
const C9_LIMIT=4096;
const c9assert=(x,code)=>{if(!x)throw Object.assign(Error(code),{code});};
const c9canon=x=>Array.isArray(x)?x.map(c9canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,c9canon(x[k])])):x;
const c9eq=(a,b)=>JSON.stringify(c9canon(a))===JSON.stringify(c9canon(b));
const c9keys=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===k;
const c9storage=c=>typeof c==='string'&&/^AL\d{2,3}$/.test(c)&&Number(c.slice(2))>=53&&Number(c.slice(2))<=328&&c==='AL'+Number(c.slice(2));
function c9slot(c,slot){const r=C8_SLOTS[slot];return !!r&&typeof c==='string'&&c===r[0]+Number(c.slice(2))&&Number(c.slice(2))>=r[1]&&Number(c.slice(2))<=r[2];}
function c9op(o,internal=false){c9assert(c9keys(o,'catalogId,id,quantity,type')&&typeof o.id==='string'&&(o.type==='adopt'?internal&&/^C10-[a-f0-9]{32}$/.test(o.id):/^C9-[a-f0-9]{32}$/.test(o.id))&&C8_SPEC.has(o.catalogId)&&(['grant','spend','equip','unequip'].includes(o.type)||internal&&o.type==='adopt')&&Number.isSafeInteger(o.quantity)&&o.quantity>=1&&o.quantity<=10000&&(!['equip','unequip'].includes(o.type)||o.quantity===1),'C9_INVALID_OP');return {id:o.id,type:o.type,catalogId:o.catalogId,quantity:o.quantity};}
function c9apply(map,used,receipt){
 c9assert(receipt?.op?.type==='adopt'?c9keys(receipt,'cell,equipCell,op,originalRaw')&&typeof receipt.originalRaw==='string'&&receipt.originalRaw.length>0&&receipt.originalRaw.length<=50000:c9keys(receipt,'cell,equipCell,op'),'C9_RECEIPT_INVALID');const op=c9op(receipt.op,true),spec=C8_SPEC.get(op.catalogId),old=map.get(op.catalogId),cell=receipt.cell,e=receipt.equipCell;
 c9assert(c9storage(cell)&&(!old||old.cell===cell),'C9_STORAGE_CELL');
 const item=old?{...old,equipCells:old.equipCells.slice()}:{catalogId:op.catalogId,cell,quantity:0,equipCells:[]};
 if(op.type==='adopt'){c9assert(!old&&e===null&&!used.has(cell),'C10_IMPORT_COLLISION');item.quantity=op.quantity;used.set(cell,op.catalogId);}
 if(op.type==='grant'){c9assert(e===null&&(!old?!used.has(cell):used.get(cell)===op.catalogId),'C9_STORAGE_COLLISION');item.quantity+=op.quantity;c9assert(item.quantity<=spec.cap,'C9_CATALOG_LIMIT');used.set(cell,op.catalogId);}
 if(op.type==='spend'){c9assert(e===null&&old&&item.quantity-op.quantity>=item.equipCells.length,'C9_INSUFFICIENT_AVAILABLE');item.quantity-=op.quantity;}
 if(op.type==='equip'){c9assert(old&&item.quantity>item.equipCells.length&&c9slot(e,spec.slot)&&!used.has(e),'C9_NO_EQUIPMENT_SLOT');item.equipCells.push(e);used.set(e,op.catalogId);}
 if(op.type==='unequip'){c9assert(old&&item.equipCells.at(-1)===e&&used.get(e)===op.catalogId,'C9_NOT_EQUIPPED');item.equipCells.pop();used.delete(e);}
 if(item.quantity===0){map.delete(op.catalogId);used.delete(cell);}else map.set(op.catalogId,item);
}
function c9replay(history){c9assert(Array.isArray(history)&&history.length<=C9_LIMIT,'C9_HISTORY_INVALID');const map=new Map(),used=new Map(),ids=new Set();let cleanup=0;for(let i=0;i<history.length;i++){const r=history[i],o=c9op(r?.op,true);c9assert(o.type!=='adopt'||i===0||history[i-1].op.type==='adopt','C10_IMPORT_ORDER');c9assert(!ids.has(o.id),'C9_DUPLICATE_ID');ids.add(o.id);const before=map.get(o.catalogId);cleanup-=before?1+before.equipCells.length:0;c9apply(map,used,r);const after=map.get(o.catalogId);cleanup+=after?1+after.equipCells.length:0;c9assert(C9_LIMIT-i-1>=cleanup,'C9_RESERVE_CLEANUP');}return {map,used,stacks:[...map.values()].sort((a,b)=>a.catalogId.localeCompare(b.catalogId))};}
function c9plan(history,input,freeStorage,freeEquip){const op=c9op(input),{map,used}=c9replay(history),old=map.get(op.catalogId);c9assert(!history.some(r=>r.op.id===op.id)&&history.length<C9_LIMIT,'C9_JOURNAL_FULL_OR_REPLAY');const cell=old?.cell||(op.type==='grant'?freeStorage.find(c=>c9storage(c)&&!used.has(c)):null),equipCell=op.type==='equip'?(freeEquip.find(c=>c9slot(c,C8_SPEC.get(op.catalogId).slot)&&!used.has(c))||null):op.type==='unequip'?(old?.equipCells.at(-1)||null):null;const r={op,cell,equipCell};c9replay([...history,r]);return r;}
function c9state(s){if(s===undefined||s===null)return {history:[],ack:0};c9assert(c9keys(s,'ack,history')&&Number.isSafeInteger(s.ack)&&s.ack>=0&&Array.isArray(s.history)&&s.ack<=s.history.length&&s.history.length-s.ack<=1,'C9_STATE_INVALID');c9replay(s.history);return s;}
function c9view(s){s=c9state(s);const a=c9replay(s.history.slice(0,s.ack)).map,d=c9replay(s.history).map;return {eventEffectsEnabled:false,ack:s.ack,operations:s.history.length,limit:C9_LIMIT,items:[...new Set([...d.keys(),...a.keys()])].sort().map(id=>{const x=d.get(id),y=a.get(id);return {catalogId:id,name:C8_SPEC.get(id).name,slotKey:C8_SPEC.get(id).slot,cell:(x||y).cell,quantity:x?.quantity||0,confirmedQuantity:y?.quantity||0,equipped:x?.equipCells.length||0,confirmedEquipped:y?.equipCells.length||0,equipCells:x?.equipCells||[]};})};}
export {C9_LIMIT,c9assert,c9eq,c9keys,c9op,c9replay,c9plan,c9state,c9view};
export const c9hash=h=>createHash('sha256').update(JSON.stringify(c9canon(h))).digest('hex');
