import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {peekPilotCache,mutatePilotStockC8} from './_shared/_pilot-equipment-cache-v49.mjs';
import {hasActivePilot,LOTTA} from './_shared/_lotta-equipment-v49.mjs';
import {c8op} from './_shared/_lotta-stock-v495c8.mjs';
const assertUnlocked=async()=>{if(await hasActivePilot(getStore({name:'gosmag-event-signups',consistency:'strong'}),getStore({name:'gosmag-events',consistency:'strong'})))throw Object.assign(Error('PILOT_LOCKED'),{code:'PILOT_LOCKED'});};
export function createHandler({read=()=>peekPilotCache(),mutate=op=>mutatePilotStockC8(op,{assertUnlocked}),session=readSession}={}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{const s=session(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);if((s.role!=='admin'&&s.cid!==LOTTA)||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'OWNER_OR_ORIGIN_REQUIRED'},403);
 if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-stock')!=='V495C8')return json({ok:false,error:'INVALID_HEADERS'},400);
 const raw=await request.text();if(raw.length>512)return json({ok:false,error:'INVALID_REQUEST'},400);const b=JSON.parse(raw);if(!b||Object.keys(b).sort().join(',')!=='approval,op'||b.approval!=='LOTTA_C8_TEST_ONLY')return json({ok:false,error:'INVALID_REQUEST'},400);
 const op=b.op===null?null:c8op(b.op);if(op&&s.role!=='admin'&&['grant','spend'].includes(op.type))return json({ok:false,error:'ADMIN_REQUIRED'},403);
 const v=op?await mutate(op):await read();if(!v||v.stockTrial?.ackCount!==4||v.items.length!==8||!v.stockC7||v.stockC7.ack<1||v.stockC7.items.some(x=>x.quantity!==0))throw Error('C8_PILOT_NOT_READY');
 return json({ok:true,owner:LOTTA,originalOwned:v.items.length,originalEquipped:v.items.filter(x=>x.equipped).length,previousOperations:v.stockC7.ack,stock:v.stockC8,sync:v.sync},200);
 }catch(e){const code=(typeof e?.message==='string'&&/^C8_[A-Z0-9_]{1,57}$/.test(e.message)?e.message:null)||[e?.code,e?.message].find(x=>typeof x==='string'&&/^[A-Z0-9_]{1,60}$/.test(x))||'C8_BLOCKED';return json({ok:false,error:code},409);}
};}
export default createHandler();
