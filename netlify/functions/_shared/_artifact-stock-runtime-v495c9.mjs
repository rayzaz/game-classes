import {getCharacterDbStore} from '../_character-db/store.mjs';
import {peekPilotRolloutProof} from './_pilot-equipment-cache-v49.mjs';
import {createC9Service,c9gas} from './_artifact-stock-service-v495c9.mjs';
import {c7state,c7view} from './_lotta-stock-v495c7.mjs';
import {c8state,c8replay} from './_lotta-stock-v495c8.mjs';
// Actual acknowledged C7 quantity cycle, and C8 equip/unequip cycle. A six-step
// C8 smoke test is not necessary after the quantity path passed in C7.
function quantityCycle(history){
 const stock=new Map(),granted=new Set();let multi=false,partial=false,full=false;
 for(const o of history){const before=stock.get(o.catalogId)||0;if(o.type==='grant'){granted.add(o.catalogId);multi ||= o.quantity>1;stock.set(o.catalogId,before+o.quantity);}else{partial ||= before>o.quantity;full ||= before===o.quantity;stock.set(o.catalogId,before-o.quantity);}}
 return multi&&partial&&full&&granted.size>=2&&[...stock.values()].every(x=>x===0);
}
const match=(op,[id,type,q])=>op?.catalogId===id&&op?.type===type&&op?.quantity===q;
export function c9pilotReadyView(v,proof){try{
 if(!v||!proof||v.items.length!==8||v.items.filter(x=>x.equipped).length!==7||v.stockTrial?.ackCount!==4||v.stockTrial.active===true||v.sync?.pending!==0||v.sync?.status!=='synced'||v.stockC7.ack!==v.stockC7.operations||v.stockC8.ack!==v.stockC8.operations||v.stockC8.items.length!==0)return false;
 const h7=proof.c7History,h8=proof.c8History;
 if(!Array.isArray(h7)||!Array.isArray(h8)||h7.length!==v.stockC7.ack||h8.length!==v.stockC8.ack)return false;
 c7state({history:h7,ack:h7.length});c8state({history:h8,ack:h8.length});
 if(c7view({history:h7,ack:h7.length}).items.some(x=>x.quantity!==0||x.confirmedQuantity!==0)||c8replay(h8).stacks.length!==0)return false;
 if(!quantityCycle(h7))return false;
 // Check the actual four-operation C8 receipt chain for the same item and slot.
 return h8.some((a,i)=>{const [g,e,u,s]=h8.slice(i,i+4);return match(g?.op,['ART-0001','grant',1])&&match(e?.op,['ART-0001','equip',1])&&match(u?.op,['ART-0001','unequip',1])&&match(s?.op,['ART-0001','spend',1])&&g.cell===e.cell&&g.cell===u.cell&&g.cell===s.cell&&!!e.equipCell&&e.equipCell===u.equipCell;});
 }catch{return false;}}
export async function c9pilotReady(){const proof=await peekPilotRolloutProof();return !!proof&&c9pilotReadyView(proof.view,proof);}
import {createReviewRepository,STORE_NAME} from './_inventory-review-decisions-v495c6.mjs';
import {gasRead} from '../admin-inventory-review-v495c4.mjs';
async function readDecisions(owner){const {getStore}=await import('@netlify/blobs');return createReviewRepository(getStore({name:STORE_NAME,consistency:'strong'}),{readInventory:gasRead}).read(owner);}
export const c9service=()=>createC9Service({store:getCharacterDbStore(),gas:c9gas,pilotReady:c9pilotReady,readDecisions});
