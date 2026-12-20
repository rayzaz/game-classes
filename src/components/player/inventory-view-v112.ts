import type {C8Row} from './lotta-stock-c8-client';
export const equipmentSlots=[['headNeck','Голова и шея','🎩'],['torso','Торс','👕'],['shouldersArms','Плечи и руки','🧤'],['belt','Пояс','🪢'],['back','Спина','🧥'],['legsShoes','Ноги и обувь','🥾']] as const;
export const storageTabs=[['amulets','Артефакты и амулеты', '📿'],['potions','Зелья','🧪'],['securities','Ценные бумаги','📜'],['miscellaneous','Всякая всячина','🎒']] as const;
export type EquipmentSlot=typeof equipmentSlots[number][0];
export type StorageTab=typeof storageTabs[number][0];
export type InventoryV112={equipment:Record<EquipmentSlot,string[]>;storage:Record<StorageTab,string[]>};
export const emptyInventory:InventoryV112={equipment:{headNeck:[],torso:[],shouldersArms:[],belt:[],back:[],legsShoes:[]},storage:{amulets:[],potions:[],securities:[],miscellaneous:[]}};
export const inventoryNorm=(s:string)=>s.normalize('NFC').trim().replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ');
export const searchNorm=(s:string)=>inventoryNorm(s).toLowerCase().replace(/ё/g,'е');
// The cabinet's old data can arrive later than the confirmed managed stock. The
// mirrored string is not a second item. Different legacy names remain visible.
export function managedMirrorNames(rows:C8Row[]){
 const names=new Set<string>();
 for(const x of rows)for(const quantity of [x.quantity,x.confirmedQuantity])if(quantity>0){
  const raw=x.catalogId+' '+x.name+' '+quantity+' шт';
  names.add(inventoryNorm(raw));names.add(inventoryNorm('СИРА C9 — '+raw));
 }
 return names;
}
export function legacyOnly(values:string[]|undefined,names:Set<string>){
 return (values||[]).filter(s=>!names.has(inventoryNorm(s)));
}
export function equipmentRows(rows:C8Row[],slot:EquipmentSlot){
 return rows.filter(x=>x.slotKey==='equipment.'+slot&&x.equipped>0);
}
export function filterManaged(rows:C8Row[],filter:string,q:string,describe:(row:C8Row)=>string){
 const search=searchNorm(q);
 return rows.filter(x=>(x.quantity>0||x.confirmedQuantity>0)&&(filter==='all'||(filter==='equipped'?x.equipped>0:x.quantity>x.equipped))&&searchNorm(x.name+' '+describe(x)).includes(search));
}
