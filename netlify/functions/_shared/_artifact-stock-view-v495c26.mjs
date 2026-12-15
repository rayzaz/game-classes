// Shared display-only quantities. No mutation, storage, event reservation or grant authority.
export function stockCounts(owned,equipped,reserved){
  if(![owned,equipped,reserved].every(n=>Number.isSafeInteger(n)&&n>=0)||equipped>owned||reserved>owned-equipped)throw Error('INVALID_STOCK_VIEW');
  return {owned,equipped,reserved,available:owned-equipped-reserved};
}
// Pilot instances are individually owned and have no separate reservation ledger.
// This does not imply they can be spent or used outside pilot events.
export function pilotStock(item){
  if(typeof item?.equipped!=='boolean')throw Error('INVALID_PILOT_STOCK');
  return {...stockCounts(1,Number(item.equipped),0),testOnly:true};
}
// Input is a row from validated C20 stackView, never a client-supplied import.
export function stackStock(row){
  const counts=stockCounts(row?.owned,row?.equipped,row?.reserved);
  if(row.available!==counts.available)throw Error('INVALID_STOCK_VIEW');
  return {...counts,testOnly:false};
}
