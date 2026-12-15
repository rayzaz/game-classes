export type Owner = {owner:string; issues:string[]};
export type InventoryRow = {cell:string;area:string;raw:string;quantity:number|null;identity:string;catalogId:string|null;candidates:string[];proposedText:string|null;reasons:string[]};
export type Report = {summary:{owner:string;status:string;sourceRevision:string;entries:number;cleanRows:number;cleanUnits:number|null;freeStorage:number;blockers:string[]}; rows:InventoryRow[]};
export type ReadState = {status:'loading'|'ready'|'error'|'blocked';report?:Report;error?:string};
export type Decision = {owner:string;revision:string;cell:string;area:string;raw:string;quantity:number|null;catalogId:string|null;kind:'catalog'|'legacy'|'pending';proposedQuantity:number|null;note:string};
export const norm=(s:string)=>s.normalize('NFC').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
const historical:Record<string,{raw:string;quantity:number;ids:string[];note:string}>={
 'nero:AL54':{raw:'🏆 [Фестиваль осени] Слеза дриады',quantity:1,ids:['ART-0088'],note:'Высокая: сохранить фестивальную отметку.'},
 'ren:AL57':{raw:'карта ворот',quantity:1,ids:['ART-0228'],note:'Низкая: неизвестен исходный эффект.'},
 'lumin:AL99':{raw:'кровавая бабочка',quantity:1,ids:['ART-0227'],note:'Вероятно: снимает кровотечение; старый эффект неизвестен.'},
 'lumin:AL199':{raw:'кровавая бабочка',quantity:1,ids:['ART-0227'],note:'Вероятно: отдельно проверить повтор.'},
 'ariadna:AL74':{raw:'Фенрирская лягушка древолаз',quantity:1,ids:['ART-0222','ART-0209'],note:'Низкая: ни один кандидат не совпадает полностью.'},
 'ariadna:AL87':{raw:'кольцо Телепортации на базу призраков',quantity:1,ids:['ART-0133'],note:'Вероятно: различается форма кольцо / камень.'},
 'shindo:AL58':{raw:'живые змеиные кнуты',quantity:1,ids:['ART-0145'],note:'Вероятно: уточнить множественное число.'},
 'mani:AL53':{raw:'хрустальная роза (1)',quantity:1,ids:['ART-0183','ART-0244'],note:'Низкая: старый эффект неизвестен.'},
 'mani:AL55':{raw:'воскрешающее перо (5)',quantity:5,ids:['ART-0144'],note:'Высокая: совпадает назначение.'},
 'anika-lovell:AL55':{raw:'путеводный огонек',quantity:1,ids:['ART-0083'],note:'Вероятно: ведёт к цели; исходный эффект неизвестен.'}
};
export function suggestions(owner:string,row:InventoryRow){
 const h=historical[owner+':'+row.cell];
 const match=row.identity==='UNMATCHED'&&h&&row.area==='storage.amulets'&&norm(row.raw)===norm(h.raw)&&row.quantity===h.quantity;
 return {ids:Array.from(new Set([...(row.catalogId?[row.catalogId]:[]),...row.candidates,...(match?h.ids:[])])),note:match?h.note:''};
}
export function decisionKey(owner:string,cell:string){return JSON.stringify([owner,cell]);}
export function isCurrent(d:Decision|undefined,report:Report,row:InventoryRow){return !!d&&d.owner===report.summary.owner&&d.revision===report.summary.sourceRevision&&d.cell===row.cell&&d.area===row.area&&d.raw===row.raw&&d.quantity===row.quantity;}
export function makeDecision(report:Report,row:InventoryRow,kind:Decision['kind'],catalogId:string|null,proposedQuantity:number|null,note:string,ids:Set<string>):Decision{
 if(!report.rows.some(r=>r.cell===row.cell&&r.area===row.area&&r.raw===row.raw&&r.quantity===row.quantity)||report.summary.owner==='lotta-farren')throw Error('Запись не принадлежит текущему отчёту');
 if(!['catalog','legacy','pending'].includes(kind)||kind==='catalog'&&(!catalogId||!ids.has(catalogId))||kind!=='catalog'&&catalogId!==null)throw Error('Выбери ID из каталога');
 if(proposedQuantity!==null&&(!Number.isSafeInteger(proposedQuantity)||proposedQuantity<1))throw Error('Количество должно быть целым положительным числом');
 if(proposedQuantity!==null&&proposedQuantity!==row.quantity&&!note.trim())throw Error('Укажи причину изменения количества');
 return {owner:report.summary.owner,revision:report.summary.sourceRevision,cell:row.cell,area:row.area,raw:row.raw,quantity:row.quantity,kind,catalogId,proposedQuantity,note:note.trim()};
}
export function draftStatus(d:Decision,states:Record<string,ReadState>){const s=states[d.owner];if(!s||s.status!=='ready'||!s.report)return 'not_verified';const r=s.report.rows.find(r=>r.cell===d.cell);return r&&isCurrent(d,s.report,r)?'current':'stale';}
export async function readQueue<T>(items:T[],read:(item:T)=>Promise<void>,signal:AbortSignal,concurrency=2){let i=0;async function worker(){while(!signal.aborted){const n=i++;if(n>=items.length)return;await read(items[n]);}}await Promise.all(Array.from({length:Math.min(concurrency,items.length)},()=>worker()));}

export function validDraft(value:unknown):value is Decision{
 if(!value||typeof value!=='object')return false;
 const d=value as Decision;
 return typeof d.owner==='string'&&/^[a-z0-9][a-z0-9_-]{0,127}$/.test(d.owner)&&d.owner!=='lotta-farren'&&typeof d.revision==='string'&&/^[a-f0-9]{64}$/.test(d.revision)&&typeof d.cell==='string'&&/^[A-Z]{2}[0-9]{2,3}$/.test(d.cell)&&typeof d.area==='string'&&typeof d.raw==='string'&&(d.quantity===null||Number.isSafeInteger(d.quantity)&&d.quantity>0)&&['catalog','legacy','pending'].includes(d.kind)&&(d.kind==='catalog'?typeof d.catalogId==='string'&&/^ART-\d{4}$/.test(d.catalogId):d.catalogId===null)&&(d.proposedQuantity===null||Number.isSafeInteger(d.proposedQuantity)&&d.proposedQuantity>0)&&typeof d.note==='string'&&(d.proposedQuantity===null||d.proposedQuantity===d.quantity||!!d.note.trim());
}
export function parseDrafts(values:unknown):Record<string,Decision>{
 if(!Array.isArray(values)||values.length>20000||!values.every(validDraft))throw Error('Некорректный файл решений');
 const result:Record<string,Decision>={};for(const d of values){const key=decisionKey(d.owner,d.cell);if(Object.prototype.hasOwnProperty.call(result,key))throw Error('Повтор записи в файле решений');result[key]={owner:d.owner,revision:d.revision,cell:d.cell,area:d.area,raw:d.raw,quantity:d.quantity,kind:d.kind,catalogId:d.catalogId,proposedQuantity:d.proposedQuantity,note:d.note};}return result;
}
