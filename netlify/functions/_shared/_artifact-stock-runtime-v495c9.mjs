import {getCharacterDbStore} from '../_character-db/store.mjs';
import {peekPilotCache} from './_pilot-equipment-cache-v49.mjs';
import {createC9Service,c9gas} from './_artifact-stock-service-v495c9.mjs';
export function c9pilotReadyView(v){return !!v&&v.items.length===8&&v.items.filter(x=>x.equipped).length===7&&v.stockTrial?.ackCount===4&&v.stockC7?.ack>=5&&v.stockC7.items.every(x=>x.quantity===0)&&v.stockC8?.ack>=6&&v.stockC8.ack===v.stockC8.operations&&v.stockC8.items.length===0&&v.sync.pending===0&&v.sync.status==='synced';}
export async function c9pilotReady(){return c9pilotReadyView(await peekPilotCache());}
export const c9service=()=>createC9Service({store:getCharacterDbStore(),gas:c9gas,pilotReady:c9pilotReady});
