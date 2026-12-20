import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {getCharacterDbStore} from './_character-db/store.mjs';
import {createC9Service,c9gas} from './_shared/_artifact-stock-service-v495c9.mjs';
import {c9pilotReady} from './_shared/_artifact-stock-runtime-v495c9.mjs';
import {createReviewRepository,STORE_NAME} from './_shared/_inventory-review-decisions-v495c6.mjs';
import {gasRead} from './admin-inventory-review-v495c4.mjs';
import {createConnectOnly,createConnectHandler} from './_shared/_inventory-connect-v111.mjs';
const connectFor=()=>{
 const readJournal=owner=>createReviewRepository(getStore({name:STORE_NAME,consistency:'strong'}),{readInventory:gasRead}).read(owner);
 return createConnectOnly({store:getStore({name:'sira-inventory-connect-v111',consistency:'strong'}),readInventory:gasRead,readJournal,
 serviceFor:(readDecisions=readJournal)=>createC9Service({store:getCharacterDbStore(),gas:c9gas,pilotReady:c9pilotReady,readDecisions})});
};
export default createConnectHandler({sessionFor:readSession,connectFor,json});
