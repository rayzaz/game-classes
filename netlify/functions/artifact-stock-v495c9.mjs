import {json,readSession} from './_shared/_auth.mjs';
import {c9owner} from './_shared/_artifact-stock-service-v495c9.mjs';
import {c9op,c9keys} from './_shared/_artifact-stock-v495c9.mjs';
import {c9service} from './_shared/_artifact-stock-runtime-v495c9.mjs';
export function createHandler({session=readSession,service=c9service}={}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{const s=session(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);if(request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ORIGIN_REQUIRED'},403);if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-stock')!=='V495C9')return json({ok:false,error:'INVALID_HEADERS'},400);
 const raw=await request.text();if(raw.length>4096)return json({ok:false,error:'INVALID_REQUEST'},400);let b;try{b=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_REQUEST'},400);}if(!b||!c9owner(b.owner)||!['read','activate','change','sync','legacyPreview','legacyActivate'].includes(b.action))return json({ok:false,error:'INVALID_REQUEST'},400);const admin=s.role==='admin';if(!admin&&s.cid!==b.owner)return json({ok:false,error:'OWNER_REQUIRED'},403);
 const api=service();
 if(b.action==='legacyPreview'&&c9keys(b,'action,owner')){if(!admin)return json({ok:false,error:'ADMIN_REQUIRED'},403);return json(await api.previewLegacy(b.owner));}
 if(b.action==='legacyActivate'&&c9keys(b,'action,approval,owner,planHash')&&b.approval==='ENABLE_LEGACY_OWNER_C10'){if(!admin)return json({ok:false,error:'ADMIN_REQUIRED'},403);return json(await api.activateLegacy(b.owner,b.planHash,String(s.sub||s.login||s.cid||'admin').slice(0,200)));}if(b.action==='read'&&c9keys(b,'action,owner'))return json(await api.read(b.owner));
 if(b.action==='activate'&&c9keys(b,'action,approval,owner,sourceRevision')&&b.approval==='ENABLE_EMPTY_OWNER_C9'){if(!admin)return json({ok:false,error:'ADMIN_REQUIRED'},403);return json(await api.activate(b.owner,b.sourceRevision,String(s.login||s.cid||'admin').slice(0,200)));}
 if(b.action==='change'&&c9keys(b,'action,op,owner')){const op=c9op(b.op);if(!admin&&['grant','spend','rebind'].includes(op.type))return json({ok:false,error:'ADMIN_REQUIRED'},403);return json(await api.enqueue(b.owner,op));}
 if(b.action==='sync'&&c9keys(b,'action,owner'))return json(await api.sync(b.owner,{force:admin}));
 return json({ok:false,error:'INVALID_REQUEST'},400);
 }catch(e){const error=[e?.code,e?.message].find(x=>typeof x==='string'&&/^[A-Z0-9_]{1,60}$/.test(x))||'C9_BLOCKED';return json({ok:false,error},409);}
};}
export default createHandler();
