// Admin-only four-step non-game trial. No arbitrary quantity, owner, or item parameters.
import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {peekPilotCache,mutatePilotTrial} from './_shared/_pilot-equipment-cache-v49.mjs';
import {hasActivePilot} from './_shared/_lotta-equipment-v49.mjs';
const assertUnlocked=async()=>{if(await hasActivePilot(getStore({name:'gosmag-event-signups',consistency:'strong'}),getStore({name:'gosmag-events',consistency:'strong'})))throw Object.assign(Error('PILOT_LOCKED'),{code:'PILOT_LOCKED'});};
export function createHandler({read=()=>peekPilotCache(),mutate=step=>mutatePilotTrial(step,{assertUnlocked})}={}){return async request=>{
  if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'AUTH_REQUIRED'},401);
    if(session.role!=='admin'||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ADMIN_OR_ORIGIN_REQUIRED'},403);
    if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-smoke')!=='V495C27')return json({ok:false,error:'APPROVAL_REQUIRED'},400);
    const raw=await request.text();if(raw.length>160)return json({ok:false,error:'INVALID_REQUEST'},400);
    const b=JSON.parse(raw);if(!b||Object.keys(b).sort().join(',')!=='approval,step'||b.approval!=='RUN_LOTTA_TEST_STACK'||!Number.isInteger(b.step)||b.step<0||b.step>4)return json({ok:false,error:'INVALID_REQUEST'},400);
    const v=b.step===0?await read():await mutate(b.step);if(!v)throw Object.assign(Error('PILOT_NOT_INITIALIZED'),{code:'PILOT_NOT_INITIALIZED'});
    return json({ok:true,owner:'lotta-farren',originalOwned:v.items.length,originalEquipped:v.items.filter(i=>i.equipped).length,trial:v.stockTrial??null,sync:v.sync,bankWrites:0,otherCharacterWrites:0},200);
  }catch(e){const reason=[e?.code,e?.pilotGasReason,e?.message].find(x=>typeof x==='string'&&/^[A-Z_]{1,60}$/.test(x))||'TRIAL_BLOCKED';console.log('V495C27 BLOCKED '+reason);return json({ok:false,error:reason},409);}
};}
export default createHandler();
