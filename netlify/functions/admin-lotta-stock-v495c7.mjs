import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {peekPilotCache,mutatePilotStockC7} from './_shared/_pilot-equipment-cache-v49.mjs';
import {hasActivePilot} from './_shared/_lotta-equipment-v49.mjs';
import {c7op} from './_shared/_lotta-stock-v495c7.mjs';
const assertUnlocked=async()=>{if(await hasActivePilot(getStore({name:'gosmag-event-signups',consistency:'strong'}),getStore({name:'gosmag-events',consistency:'strong'})))throw Object.assign(Error('PILOT_LOCKED'),{code:'PILOT_LOCKED'});};
export function createHandler({read=()=>peekPilotCache(),mutate=op=>mutatePilotStockC7(op,{assertUnlocked}),session=readSession}={}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{const s=session(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);if(s.role!=='admin'||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ADMIN_OR_ORIGIN_REQUIRED'},403);
 if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-stock')!=='V495C7')return json({ok:false,error:'INVALID_HEADERS'},400);
 const raw=await request.text();if(raw.length>512)return json({ok:false,error:'INVALID_REQUEST'},400);const b=JSON.parse(raw);
 if(!b||Object.keys(b).sort().join(',')!=='approval,op'||b.approval!=='LOTTA_C7_TEST_ONLY')return json({ok:false,error:'INVALID_REQUEST'},400);
 const v=b.op===null?await read():await mutate(c7op(b.op));if(!v||v.stockTrial?.ackCount!==4||v.items.length!==8)throw Object.assign(Error('C7_PILOT_NOT_READY'),{code:'C7_PILOT_NOT_READY'});
 return json({ok:true,owner:'lotta-farren',originalOwned:v.items.length,originalEquipped:v.items.filter(x=>x.equipped).length,stock:v.stockC7,sync:v.sync},200);
 }catch(e){const code=[e?.code,e?.message].find(x=>typeof x==='string'&&/^[A-Z0-9_]{1,60}$/.test(x))||'C7_BLOCKED';return json({ok:false,error:code},409);}
};}
export default createHandler();
