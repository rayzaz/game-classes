import {json,readSession} from './_shared/_auth.mjs';
import {CATALOG_VERSION,artifacts,byArtifactId,artifactSummary} from './_shared/_artifact-catalog-v492.mjs';
// The catalog is an authenticated descriptive reference only. Non-admins do not
// receive internal release decisions, draft effects, probability or approval notes.
const publicSummary=a=>({...artifactSummary(a),mechanicsStatus:''});
const PUBLIC_FIELDS=['Условия активации','Расход ресурсов','Длительность','Перезарядка','Количество применений','Ограничения','Недостатки и проклятия','Ремонт / разрушение','Совместимость','Комплект / серия'];
export function createCatalogHandler({sessionFor=readSession}={}){return async function(request){
 if(request.method!=='GET')return json({ok:false,error:'Метод не поддерживается'},405);
 let session;try{session=sessionFor(request);}catch{return json({ok:false,error:'Авторизация недоступна'},503);}
 if(!session)return json({ok:false,error:'Войдите в личный кабинет'},401);
 if(session.role!=='admin'&&session.role!=='player')return json({ok:false,error:'Нет доступа'},403);
 const admin=session.role==='admin',id=new URL(request.url).searchParams.get('id');
 if(id!==null){const a=byArtifactId.get(id);if(!a)return json({ok:false,error:'Артефакт не найден'},404);
 const item=admin?a:{...publicSummary(a),description:a.description,type:a.type,details:Object.fromEntries(Object.entries(a.details||{}).filter(([k,v])=>PUBLIC_FIELDS.includes(k)&&v!=='Требует уточнения')),effects:[]};
 return json({ok:true,version:CATALOG_VERSION,item});}
 return json({ok:true,version:CATALOG_VERSION,items:artifacts.map(admin?artifactSummary:publicSummary)});
};}
export default createCatalogHandler();
