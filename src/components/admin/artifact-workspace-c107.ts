import type {Decision,InventoryRow,Report} from './inventory-review-model';
import type {C9View} from '../player/ManagedStockC9';
export type RowState='unresolved'|'individual'|'matched';
export type Filters='all'|'unresolved'|'individual'|'matched'|'clean'|'unchecked';
export type OwnerSnapshot={report?:Report;decisions?:Record<string,Decision>;stock?:C9View;error?:string;loading?:boolean};
export function isManaged(r:InventoryRow,stock?:C9View){
 // Never infer ownership just from ART-ID or a generic note. Match server-confirmed
 // quantity, physical cell and canonical text. While pending, do not classify as clean.
 if(!stock?.active||!stock.stock)return false;
 return stock.stock.items.some(x=>x.confirmedQuantity>0&&(r.cell===x.cell||x.equipCells.includes(r.cell))&&
   (r.raw===`${x.catalogId} ${x.name} ${x.confirmedQuantity} шт`||r.raw===`СИРА C9 — ${x.catalogId} ${x.name} ${x.confirmedQuantity} шт`));
}
export const oldRows=(r?:Report,stock?:C9View)=>r?.rows.filter(x=>!isManaged(x,stock))||[];
export function sameRow(d:Decision|undefined,report:Report,row:InventoryRow){return !!d&&d.owner===report.summary.owner&&d.cell===row.cell&&d.area===row.area&&d.raw===row.raw&&d.quantity===row.quantity;}
export function rowState(d:Decision|undefined,report:Report,row:InventoryRow):RowState{
 // A retained individual row is never automatically imported. Keep the decision visible
 // as long as its actual displayed identity and quantity match; revision changes elsewhere
 // do not make a retained item a new task. Catalog matching is still a saved decision;
 // the UI separately identifies stale plans before any physical migration.
 if(!d||!sameRow(d,report,row))return 'unresolved';
 if(d.kind==='legacy')return 'individual';
 return d.kind==='catalog'?'matched':'unresolved';
}
export function summarize(s:OwnerSnapshot|undefined){
 if(!s?.report||!s.decisions||!s.stock||s.stock.sync?.pending||s.error||s.loading)return null;
 const rows=oldRows(s.report,s.stock),counts={unresolved:0,individual:0,matched:0,total:rows.length};
 for(const r of rows)counts[rowState(s.decisions[r.cell],s.report,r)]++;
 return counts;
}
export function matchesFilter(s:OwnerSnapshot|undefined,f:Filters){const c=summarize(s);return f==='all'||(f==='unchecked'?!c:!c?false:f==='clean'?c.total===0:c[f]>0);}
export const canRebind=(r:InventoryRow)=>r.area==='storage.amulets'&&/^AL\d{2,3}$/.test(r.cell)&&Number(r.cell.slice(2))>=53&&Number(r.cell.slice(2))<=328&&r.quantity!==null&&Number.isSafeInteger(r.quantity)&&r.quantity>=1&&r.quantity<=10000&&r.raw.length<=1000&&!/🏆|\[[^\]]+\]/u.test(r.raw)&&r.reasons.every(x=>['ALIAS_REVIEW','CATALOG_REVIEW','STAR_IDENTITY_REVIEW','RENAME_FORMAT_COLLISION','DUPLICATE_OR_OVERLAP_REVIEW'].includes(x));
const fields:(keyof Decision)[]=['owner','revision','cell','area','raw','quantity','catalogId','kind','proposedQuantity','note'];
export const sameDecision=(a:Decision|undefined,b:Decision|undefined)=>!a||!b?a===b:fields.every(k=>a[k]===b[k]);
export type Journal={version:number;decisions:Decision[];owner:string};
const found=(v:Journal,d:Decision)=>v.decisions.find(x=>x.cell===d.cell);
export async function saveDirect(d:Decision,read:()=>Promise<Journal>,save:(version:number,decision:Decision)=>Promise<Journal>,step:(s:string)=>void=()=>{}){
 let base=await read(),initial=found(base,d);
 if(sameDecision(initial,d))return base;
 for(let attempt=0;attempt<3;attempt++){
  step('Сохраняем решение и проверяем ответ сервера');
  try{const v=await save(base.version,d);if(!sameDecision(found(v,d),d))throw Error('REVIEW_SAVE_UNCONFIRMED');return v;}
  catch(e){
   const code=e instanceof Error?e.message:String(e);
   if(!['STALE_REVIEW_VERSION','REVIEW_SAVE_UNCONFIRMED','REVIEW_STORE_FAILED','REQUEST_TIMEOUT','Failed to fetch','Load failed'].includes(code))throw e;
   step('Проверяем, была ли запись уже сохранена');
   const fresh=await read();
   if(sameDecision(found(fresh,d),d))return fresh;
   // Never silently overwrite a different new decision for this same item.
   if(!sameDecision(found(fresh,d),initial))throw Error('REVIEW_ROW_CONFLICT');
   if(attempt===2)throw Error('REVIEW_SAVE_UNCONFIRMED');
   base=fresh;
  }
 }
 throw Error('REVIEW_SAVE_UNCONFIRMED');
}

// Final confirmation is based on a fresh read of the real inventory report,
// not just on a server queue acknowledgement. The source must be converted
// in place or empty after merging into another managed row.
export function transferReadback(report:Report,stock:C9View,op:{sourceCell:string;catalogId:string;quantity:number}){
 if(report.summary.owner!==stock.owner||!stock.active||!stock.stock||stock.sync?.status!=='synced'||stock.sync.pending)return false;
 const target=stock.stock.items.find(x=>x.catalogId===op.catalogId&&x.confirmedQuantity>=op.quantity);
 if(!target)return false;
 const dest=report.rows.find(r=>r.cell===target.cell);
 if(!dest||!isManaged(dest,stock))return false;
 if(target.cell===op.sourceCell)return true;
 return !report.rows.some(r=>r.cell===op.sourceCell);
}

const reviewReasons:Record<string,string>={ROW_SAFETY_REVIEW:'Нестандартная или защищённая ячейка',NOTE_REVIEW:'В ячейке есть примечание',MANAGED_NOTE_REVIEW:'Системное примечание другой записи',EQUIPMENT_OWNERSHIP_REVIEW:'Старая экипировка: сначала нужно подтвердить принадлежность',NONSTANDARD_ROW:'Нестандартная строка',NON_ANCHOR:'Запись вне основной ячейки',NON_PLAIN_VALUE:'Формула или значение другого типа',STORAGE_VALIDATION:'В ячейке задана проверка данных',QUANTITY_OR_TEXT_REVIEW:'Количество или текст не распознаны',PROJECTION_MISMATCH:'Данные отчёта расходятся',CELL_REVIEW:'Ячейка вне хранилища',DUPLICATE_MANAGED_ID:'Повтор системной записи',UNKNOWN_CATALOG:'Неизвестный каталог',MANAGED_REVIEW:'Уже связанная системная запись',ORPHAN_REFERENCE:'Не найден предмет для экипировки',REFERENCE_REVIEW:'Связь экипировки требует проверки'};
export function rebindBlockReason(r:InventoryRow){
 if(canRebind(r))return '';
 const other=r.reasons.filter(x=>!['ALIAS_REVIEW','CATALOG_REVIEW','STAR_IDENTITY_REVIEW','RENAME_FORMAT_COLLISION','DUPLICATE_OR_OVERLAP_REVIEW'].includes(x));
 if(/🏆|\[[^\]]+\]/u.test(r.raw))return 'Особая отметка в названии: нельзя удалять её автоматически.';
 if(r.area!=='storage.amulets')return 'Старая экипировка: сначала нужно подтвердить принадлежность.';
 if(r.quantity===null||!Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>10000)return 'Не удалось надёжно определить количество.';
 return other.length?other.map(x=>reviewReasons[x]||x).join('; '):'Ячейка или содержание требуют отдельной проверки.';
}
