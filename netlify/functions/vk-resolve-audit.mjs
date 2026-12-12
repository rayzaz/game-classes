import { timingSafeEqual } from 'node:crypto';
import { json } from './_shared/_auth.mjs';

// Private, read-only bridge for the existing GAS character-sync client.
function authorized(request) {
  const expected=Buffer.from(String(process.env.CHARACTER_SYNC_SECRET||'').trim());
  const given=Buffer.from(String(request.headers.get('x-character-sync-secret')||'').trim());
  return expected.length>=24 && expected.length===given.length && timingSafeEqual(expected,given);
}
const validAlias=s=>typeof s==='string' && /^[a-z0-9_.]{1,100}$/i.test(s) && !/^id\d+$/i.test(s);
export function validateAliases(body) {
  if(!Array.isArray(body?.aliases)||body.aliases.length<1||body.aliases.length>5||!body.aliases.every(validAlias)||new Set(body.aliases.map(s=>s.toLowerCase())).size!==body.aliases.length)throw Error('invalid_aliases');
  return body.aliases;
}
export async function resolveAlias(alias,token,fetcher=fetch) {
  try {
    const response=await fetcher('https://api.vk.com/method/utils.resolveScreenName',{
      method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({screen_name:alias,v:'5.199',access_token:token}),signal:AbortSignal.timeout(3500)
    });
    if(!response.ok)return {alias,status:'vk_http_error',httpStatus:response.status};
    const data=await response.json();
    if(data?.error)return {alias,status:'vk_api_error',vkErrorCode:Number(data.error.error_code)||null};
    const r=data?.response;
    if(!r||!r.type)return {alias,status:'not_found'};
    if(r.type!=='user')return {alias,status:'not_user'};
    if(!Number.isSafeInteger(r.object_id)||r.object_id<1)return {alias,status:'invalid_vk_id'};
    return {alias,status:'resolved',vkId:String(r.object_id)};
  }catch{return {alias,status:'vk_request_failed'};}
}
export default async function handler(request) {
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!authorized(request))return json({ok:false,error:'unauthorized'},401);
  const token=String(process.env.SIRA_VK_API_TOKEN||'').trim();
  if(!token)return json({ok:false,error:'vk_token_not_configured'},503);
  let aliases;
  try{if(Number(request.headers.get('content-length')||0)>4096)throw Error();const raw=await request.text();if(Buffer.byteLength(raw)>4096)throw Error();aliases=validateAliases(JSON.parse(raw));}catch{return json({ok:false,error:'invalid_aliases'},422);}
  const results=[];
  for(const alias of aliases){
    if(results.length)await new Promise(r=>setTimeout(r,400));
    results.push(await resolveAlias(alias,token));
  }
  return json({ok:true,readOnly:true,results});
}
