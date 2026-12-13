import {getStore} from '@netlify/blobs';
import {readSession} from './_shared/_auth.mjs';
import {createPurchasesHandler} from './_shop/purchases.mjs';
export default createPurchasesHandler({storeFor:()=>getStore({name:'sira-shop-purchases-preview-v1',consistency:'strong'}),sessionFor:readSession,secretFor:()=>process.env.CHARACTER_SYNC_SECRET});
