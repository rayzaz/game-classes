import {json,readSession} from './_shared/_auth.mjs';
const exact=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===ks.slice().sort().join(',');
const validOwner=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,127}$/.test(x);
const fail=code=>{throw Object.assign(Error(code),{code});};
const flags=x=>Array.isArray(x)&&x.every(s=>typeof s==='string');
export function validateRead(out,owner){
 if(!out||out.ok!==true||out.readOnly!==true||out.migrationAuthorized!==false||out.writeReadiness!=='NOT_VERIFIED'||out.playerSheetWrites!==0||out.bankWrites!==0)fail('INVALID_GAS_VIEW');
 if(owner===''){
  if(out.mode!=='registry'||!Array.isArray(out.owners)||out.owners.length>1000||out.owners.some(e=>!exact(e,['owner','issues'])||typeof e.owner!=='string'||e.owner==='lotta-farren'||!flags(e.issues)))fail('INVALID_GAS_VIEW');
 }else{
  const s=out.summary,rows=out.rows;
  if(out.mode!=='owner'||!s||s.owner!==owner||!['CANDIDATE_EMPTY','CANDIDATE_STACKS','REVIEW_REQUIRED'].includes(s.status)||s.readOnly!==true||s.migrationAuthorized!==false||s.writeReadiness!=='NOT_VERIFIED'||! /^[a-f0-9]{64}$/.test(s.sourceRevision)||!Array.isArray(rows)||rows.length!==s.entries||rows.length>3030||!flags(s.blockers)||new Set(rows.map(r=>r.cell)).size!==rows.length)fail('INVALID_GAS_VIEW');
  for(const r of rows)if(!exact(r,['cell','area','raw','quantity','identity','catalogId','candidates','proposedText','reasons'])||typeof r.cell!=='string'||! /^[A-Z]{2}[0-9]{2,3}$/.test(r.cell)||typeof r.raw!=='string'||typeof r.area!=='string'||typeof r.identity!=='string'||!flags(r.reasons)||!flags(r.candidates)||!(r.quantity===null||Number.isSafeInteger(r.quantity)&&r.quantity>0)||!(r.catalogId===null||typeof r.catalogId==='string')||!(r.proposedText===null||typeof r.proposedText==='string'))fail('INVALID_GAS_ROW');
  if(rows.filter(r=>!r.reasons.length).length!==s.cleanRows||s.status==='CANDIDATE_EMPTY'&&rows.length||s.status!=='REVIEW_REQUIRED'&&s.blockers.length)fail('INVALID_GAS_VIEW');
 }
 return out;
}
export async function gasRead(owner,fetcher=fetch,env=process.env){
 const url=String(env.CHARACTER_SERVICE_URL||'').trim(),writeSecret=String(env.CHARACTER_WRITE_SECRET||'').trim();
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)||!writeSecret)fail('GAS_CONFIG_MISSING');
 let r;try{r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},cache:'no-store',redirect:'follow',signal:AbortSignal.timeout(25000),body:JSON.stringify({action:'v495c4-inventory-read',approval:'READ_ONLY_C4',owner,writeSecret})});}catch{fail('GAS_FETCH_FAILED');}
 if(!r.ok)fail('GAS_HTTP_ERROR');let out;try{out=await r.json();}catch{fail('GAS_NON_JSON');}
 if(out?.ok!==true)fail(['REGISTRY_BLOCKED','REGISTRY_CHANGED','PILOT_EXCLUDED','HEADER_MISMATCH','WRONG_SHEET'].includes(out?.error)?out.error:'GAS_REJECTED');
 return validateRead(out,owner);
}
export function createHandler({read=gasRead,session=readSession}={}){return async request=>{
 if(request.method!=='POST')return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
 try{
  const s=session(request);if(!s)return json({ok:false,error:'AUTH_REQUIRED'},401);
  if(s.role!=='admin'||request.headers.get('origin')!==new URL(request.url).origin)return json({ok:false,error:'ADMIN_OR_ORIGIN_REQUIRED'},403);
  if(request.headers.get('content-type')!=='application/json'||request.headers.get('x-sira-read')!=='V495C4')return json({ok:false,error:'INVALID_READ_REQUEST'},400);
  let b;try{const raw=await request.text();if(raw.length>256)throw Error();b=JSON.parse(raw);}catch{return json({ok:false,error:'INVALID_READ_REQUEST'},400);}
  if(!exact(b,['owner'])||!(b.owner===''||validOwner(b.owner))||b.owner==='lotta-farren')return json({ok:false,error:'INVALID_READ_REQUEST'},400);
  return json(validateRead(await read(b.owner),b.owner));
 }catch(e){const code=typeof e?.code==='string'&&/^[A-Z_]{1,60}$/.test(e.code)?e.code:'READ_FAILED';return json({ok:false,error:code},409);}
};}
export default createHandler();
