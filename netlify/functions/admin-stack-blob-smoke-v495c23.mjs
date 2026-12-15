// Temporary admin-only smoke. No GAS, bank, player registry or live inventory access.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {json,readSession} from './_shared/_auth.mjs';
import {createStackRepository} from './_shared/_artifact-stack-repository-v495c21.mjs';
import {stackView} from './_shared/_artifact-stack-model-v495c20.mjs';
import {EQUIPMENT_SLOTS} from './_shared/_artifact-ownership-v495b.mjs';
export const TEST_STORE='sira-stack-smoke-v495c23';
const PREFIX='artifact-stack-v495c21/';
const cap=Object.fromEntries(EQUIPMENT_SLOTS.map((s,i)=>[s,[3,5,4,5,3,4][i]]));
const entries=[{sourceId:'smoke-sphere',catalogId:'ART-0213',quantity:12},{sourceId:'smoke-necklace',catalogId:'ART-0192',quantity:12}];
const op=(id,type,quantity)=>({id,type,quantity,catalogId:'ART-0213'});
const fail=code=>{throw Object.assign(Error(code),{code});};
const qty=(owner,state,id='ART-0213')=>stackView(owner,state).find(s=>s.catalogId===id)?.owned;
const mirror=(owner,state)=>({ownerId:owner,stacks:state.desired});
// Only these generated keys may be accessed or deleted, even if a future model changes its key format.
export async function runSmoke(store){
  const runId=randomUUID(),owner='smoke-c23-'+runId+'-a',other='smoke-c23-'+runId+'-b';
  const keys=[PREFIX+owner,PREFIX+other], allowed=new Set(keys),created=new Set(),tests=[];
  let phase='preflight',failure=null,cleanup=false,finalQuantity=null,ackCount=null;
  const ensure=(condition,code)=>{if(!condition)fail(code);};
  const pass=(name,condition)=>{ensure(condition,'ASSERTION_FAILED');tests.push(name);};
  const rejected=async(fn,code)=>{try{await fn();}catch(e){if(e.code===code)return true;throw e;}return false;};
  const read=async k=>{ensure(allowed.has(k),'KEY_SCOPE');return store.getWithMetadata(k,{type:'json',consistency:'strong'});};
  const scoped={getWithMetadata:read,async setJSON(k,v,o){ensure(allowed.has(k),'KEY_SCOPE');ensure(created.has(k),'KEY_NOT_PREFLIGHTED');return store.setJSON(k,v,o);}};
  const repo=()=>createStackRepository(scoped,{approvedOwners:[owner,other]});
  try{
    ensure(store&&typeof store.getWithMetadata==='function'&&typeof store.setJSON==='function'&&typeof store.delete==='function','INVALID_TEST_STORE');
    // Never delete a pre-existing key, even in the improbable event of a UUID collision.
    for(const k of keys){ensure(await read(k)===null,'TEST_KEY_COLLISION');}
    for(const k of keys)created.add(k);
    phase='initialize';const r=repo(),a=await r.initialize(owner,entries,cap),b=await repo().initialize(other,entries,cap);
    pass('initialization_and_historic_stock',qty(owner,a)===12&&qty(owner,a,'ART-0192')===12&&qty(other,b)===12);
    phase='conditional_create';const original=await read(keys[0]);
    ensure(typeof original?.etag==='string'&&original.etag.length>0,'NO_ETAG');
    const duplicate=await scoped.setJSON(keys[0],a,{onlyIfNew:true});
    pass('conditional_create',duplicate?.modified===false);
    phase='grant';const g=await r.change(owner,0,op('grant-three','grant',3));
    const persisted=await repo().read(owner);
    pass('persistent_desired_and_queue',qty(owner,persisted)===15&&persisted.confirmed.find(s=>s.catalogId==='ART-0213').quantity===12&&persisted.history.length===1&&persisted.ackCount===0);
    phase='stale_cas';const stale=await scoped.setJSON(keys[0],a,{onlyIfMatch:original.etag});
    pass('stale_etag_rejected',stale?.modified===false&&equal(await repo().read(owner),persisted));
    phase='replay';const beforeReplay=await read(keys[0]),replay=await repo().change(owner,0,op('grant-three','grant',3)),afterReplay=await read(keys[0]);
    pass('replay_no_write',replay.replayed===true&&qty(owner,replay.state)===15&&beforeReplay.etag===afterReplay.etag);
    pass('reused_id_rejected',await rejected(()=>repo().change(owner,1,op('grant-three','grant',2)),'OPERATION_ID_REUSED'));
    phase='spend';const s=await r.change(owner,1,op('spend-two','spend',2));
    pass('spend_two',qty(owner,s.state)===13&&s.state.history.length===2);
    pass('other_owner_isolated',equal(await repo().read(other),b));
    phase='confirm';pass('wrong_fifo_head_rejected',await rejected(()=>repo().confirmHead(owner,'spend-two',mirror(owner,s.state)),'NOT_QUEUE_HEAD'));
    pass('wrong_mirror_rejected',await rejected(()=>repo().confirmHead(owner,'grant-three',mirror(owner,s.state)),'MIRROR_CONFLICT'));
    // Synthetic mirror only; this deliberately does not test the actual GAS transport.
    await repo().confirmHead(owner,'grant-three',mirror(owner,g.state));
    const middle=await repo().read(owner);
    pass('confirm_preserves_newer_intent',qty(owner,middle)===13&&middle.confirmed.find(x=>x.catalogId==='ART-0213').quantity===15&&middle.ackCount===1);
    await repo().confirmHead(owner,'spend-two',mirror(owner,s.state));const f=await repo().read(owner);finalQuantity=qty(owner,f);ackCount=f.ackCount;
    pass('queue_drained',finalQuantity===13&&ackCount===2&&f.revision===4&&equal(f.desired,f.confirmed)&&await repo().pendingHead(owner)===null);
    phase='final_replay';pass('replay_after_ack',(await repo().change(owner,0,op('grant-three','grant',3))).replayed===true&&qty(owner,await repo().read(owner))===13);
  }catch(e){failure={phase,code:typeof e?.code==='string'&&/^[A-Z_]{1,60}$/.test(e.code)?e.code:'TEST_FAILED'};}
  finally{
    // A failed response may still have committed, so delete each preflighted test key.
    const results=await Promise.allSettled([...created].map(async k=>{await store.delete(k);return await read(k)===null;}));
    cleanup=results.every(x=>x.status==='fulfilled'&&x.value===true);
  }
  return {ok:!failure&&cleanup,runId,store:TEST_STORE,tests:tests.length,results:tests,finalQuantity,ackCount,cleanup,failure,syntheticMirror:true,playerSheetWrites:0,bankWrites:0,liveInventoryWrites:0};
}
export function createSmokeHandler(openStore){return async request=>{
  if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  try{
    const session=readSession(request);if(!session)return json({ok:false,error:'AUTH_REQUIRED'},401);
    if(session.role!=='admin')return json({ok:false,error:'ADMIN_REQUIRED'},403);
    if(request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ORIGIN_REQUIRED'},403);
    if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-smoke')!=='V495C23')return json({ok:false,error:'APPROVAL_REQUIRED'},400);
    const body=await request.text();if(body!=='{"approval":"RUN_ISOLATED_BLOB_SMOKE"}')return json({ok:false,error:'APPROVAL_REQUIRED'},400);
    const out=await runSmoke(await openStore());console.log('V495C23 BLOB SMOKE '+JSON.stringify(out));return json(out,out.ok?200:500);
  }catch{console.log('V495C23 BLOB SMOKE BLOCKED');return json({ok:false,error:'SMOKE_UNAVAILABLE'},500);}
};}
export default createSmokeHandler(async()=>{const {getStore}=await import('@netlify/blobs');return getStore({name:TEST_STORE,consistency:'strong'});});
