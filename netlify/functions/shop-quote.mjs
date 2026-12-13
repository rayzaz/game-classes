import {json,readSession} from './_shared/_auth.mjs';
import {prepareQuote} from './_shop/checkout.mjs';
// Preview only. This endpoint cannot debit, even with environment flags set.
export default async function handler(request){
 if(request.method!=='POST')return json({ok:false,error:'Method not allowed'},405);
 let session;try{session=readSession(request);}catch{return json({ok:false,error:'Авторизация недоступна'},503);}
 if(!session)return json({ok:false,error:'Войдите на сайт'},401);
 if(session.role!=='admin')return json({ok:false,error:'Магазин пока недоступен'},403);
 try{
  const raw=await request.text();if(Buffer.byteLength(raw,'utf8')>4096)return json({ok:false,error:'Заказ слишком большой'},413);
  const p=prepareQuote(JSON.parse(raw));
  return json({ok:true,readOnly:true,checkoutEnabled:false,orderId:p.orderId,items:p.items,total:p.total,artifactDraws:p.artifactDraws});
 }catch{return json({ok:false,error:'Проверьте состав корзины'},422);}
}
