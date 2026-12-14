// V4.9.5B: shared ownership invariants. No storage, HTTP or gameplay effects.
import {createHash} from 'node:crypto';
export const EQUIPMENT_SLOTS=Object.freeze(['equipment.headNeck','equipment.torso','equipment.shouldersArms','equipment.belt','equipment.back','equipment.legsShoes']);
const slots=new Set(EQUIPMENT_SLOTS);
export const ownerIdValid=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9_-]{0,127}$/.test(id);
export const sourceIdValid=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/.test(id);
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Import identities are stable for an immutable source ID, scoped to the origin owner.
// A future transfer must preserve the identity and implement an explicit ownership ledger.
export function importedInstanceId(ownerId,sourceId){
  if(!ownerIdValid(ownerId)||!sourceIdValid(sourceId))throw Error('Invalid artifact identity');
  return 'ARTI1-'+digest([ownerId,sourceId]);
}
// Resolver is trusted server code. References are not ownership records.
export function assertOwnedGraph(ownerId,items,refs,resolve){
  if(!ownerIdValid(ownerId)||!Array.isArray(items)||!Array.isArray(refs)||typeof resolve!=='function')throw Error('Invalid ownership graph');
  const owned=new Map();
  for(const item of items){
    if(!item||item.ownerId!==ownerId||typeof item.instanceId!=='string'||!item.instanceId||owned.has(item.instanceId)||typeof item.equipped!=='boolean')throw Error('Invalid or duplicate owned instance');
    const spec=resolve(item);
    if(!spec||item.catalogId!==spec.catalogId||(spec.slotKey!==null&&!slots.has(spec.slotKey))||(item.equipped&&!spec.slotKey))throw Error('Invalid artifact definition');
    owned.set(item.instanceId,{item,spec});
  }
  const used=new Set();
  for(const ref of refs){
    const entry=owned.get(ref?.instanceId);
    if(!entry||ref.ownerId!==ownerId||used.has(ref.instanceId)||!entry.item.equipped||ref.slotKey!==entry.spec.slotKey||!ref.slotKey)throw Error('Invalid equipment reference');
    used.add(ref.instanceId);
  }
  if([...owned.values()].some(({item})=>item.equipped!==used.has(item.instanceId)))throw Error('Missing equipment reference');
  return true;
}
