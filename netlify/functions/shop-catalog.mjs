import {getStore} from '@netlify/blobs';
import {json,readSession} from './_shared/_auth.mjs';
import {STARS_STORE,STARS_KEY,viewStarsSnapshot} from './_bank-stars-v2/snapshot.mjs';
import {CATALOG,CATALOG_VERSION} from './_shop/catalog.mjs';
// Admin-only preview. Even administrators receive only their own bank account here.
export function createHandler({sessionFor=readSession,loadSnapshot=()=>getStore({name:STARS_STORE,consistency:'strong'}).get(STARS_KEY,{type:'json',consistency:'strong'})}={}){
 return async function handler(request){
  if(request.method!=='GET')return json({ok:false,error:'Покупки пока отключены'},405,{Allow:'GET'});
  let session;try{session=sessionFor(request);}catch{return json({ok:false,error:'Авторизация недоступна'},503);}
  if(!session)return json({ok:false,error:'Войдите на сайт'},401);
  if(session.role!=='admin')return json({ok:false,error:'Магазин пока на проверке'},403);
  let account=null;let balanceStatus='unavailable';
  try{
   const snapshot=await loadSnapshot();const view=viewStarsSnapshot(snapshot,session,false);
   if(view.available){account=view.ownAccount;balanceStatus=account?'available':'unlinked';}
   else if(view.stale)balanceStatus='stale';
  }catch{ /* Catalog remains visible when bank reads are unavailable. */ }
  return json({ok:true,catalogVersion:CATALOG_VERSION,items:CATALOG,account,balanceStatus,checkoutEnabled:false});
 };
}
export default createHandler();
