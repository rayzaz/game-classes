// V4.9: server-owned catalog. No order, bank, inventory or random-result writes.
export const CATALOG_VERSION = 'v49-preview-1';
const entries = [
 ['potion-bag','Сумка с зельями',200,'supplies',5,'fixed','5 зелий'],
 ['pet-combat','Боевой питомец',1000,'pets',1,'fixed','1 боевой питомец'],
 ['pet-mount','Ездовой питомец',2300,'pets',1,'fixed','1 ездовой питомец'],
 ['pet-helper','Питомец-помощник',300,'pets',1,'fixed','1 питомец-помощник'],
 ['repair','Починить сломанную вещь',200,'services',1,'service','1 услуга ремонта'],
 ['teleport-stone','Телепортационный камень',1840,'supplies',1,'fixed','1 камень · 5 применений внутри страны'],
 ['wild-library','Шальная библиотека',1700,'services',1,'random','1 случайный результат: навык, зависимость, фобия или ремесло'],
 ['artifact-weak','Слабый артефакт',230,'artifacts',1,'wheel','1 случайный слабый артефакт'],
 ['artifact-medium','Средний артефакт',500,'artifacts',1,'wheel','1 случайный средний артефакт'],
 ['artifact-strong','Сильный артефакт',850,'artifacts',1,'wheel','1 случайный сильный артефакт'],
 ['mix-small','Малая солянка',1400,'sets',5,'wheel','5 случайных артефактов'],
 ['mix-medium','Средняя солянка',2800,'sets',10,'wheel','10 случайных артефактов'],
 ['mix-large','Большая солянка',5600,'sets',20,'wheel','20 случайных артефактов'],
];
export const CATALOG = Object.freeze(entries.map(([id,name,price,category,quantity,kind,description])=>Object.freeze({id,name,price,category,quantity,kind,description})));
const byId = new Map(CATALOG.map(item=>[item.id,item]));
// Prepared for the checkout stage: clients may send only SKU and integer quantity.
// This helper does not charge or create an order. The preview has no checkout endpoint.
export function quoteCart(lines){
 if(!Array.isArray(lines)||lines.length>CATALOG.length)throw Error('Invalid cart');
 const seen=new Set();let total=0;let artifactDraws=0;
 const items=lines.map(line=>{
  if(!line||typeof line!=='object'||Array.isArray(line)||Object.keys(line).sort().join(',')!=='id,quantity')throw Error('Invalid cart line');
  const item=byId.get(line.id);
  if(!item||seen.has(item.id)||!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>99)throw Error('Invalid item or quantity');
  seen.add(item.id);const subtotal=item.price*line.quantity;total+=subtotal;
  if(item.kind==='wheel')artifactDraws+=item.quantity*line.quantity;
  return {id:item.id,quantity:line.quantity,unitPrice:item.price,subtotal};
 });
 return {catalogVersion:CATALOG_VERSION,items,total,artifactDraws};
}
